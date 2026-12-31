-- The supplier answers a claim from a link, without an account: line by line, with their own photos.
-- What they say is a proposal. It moves no money until the office takes it.

-- ---------------------------------------------------------------------------
-- What they answer
-- ---------------------------------------------------------------------------

-- Not a new `estado`: phones with an earlier app do not know it. A sent claim with an answer
-- the office has not dealt with is one with `respuesta_at`.
alter table casos
  add column respuesta_at timestamptz,
  add column respuesta_de text not null default '' check (length(respuesta_de) <= 80),
  add column respuesta_como text check (respuesta_como in ('rectificativa', 'factura')),
  add column respuesta_ref text not null default '' check (length(respuesta_ref) <= 60),
  -- What it would come to: only the lines with a price.
  add column respuesta_importe numeric(12, 2),
  -- The office asked them to look at it again.
  add column insistida_at timestamptz,
  -- What was asked for at first, once the office takes less.
  add column reclamado numeric(12, 2);

alter table caso_lineas
  -- Boxes they accept, out of the missing and the damaged. Null while they have not answered.
  add column aceptada numeric(12, 3) check (aceptada >= 0),
  add column motivo text not null default '' check (length(motivo) <= 200);

-- Theirs hang from the claim: the ones of the delivery are the store's evidence.
alter table fotos
  add column caso_id uuid references casos on delete cascade,
  drop constraint fotos_tipo_check,
  add constraint fotos_tipo_check check (tipo in ('albaran', 'incidencia', 'etiqueta', 'rotura', 'ficha', 'respuesta'));
create index fotos_caso on fotos (caso_id);

drop policy leer on fotos;
create policy leer on fotos for select to authenticated using (
  exists (select 1 from entregas e where e.id = entrega_id and veo_tienda(e.tienda_id))
  or exists (select 1 from roturas r where r.id = rotura_id and veo_tienda(r.tienda_id))
  or (caso_id is not null and cadena_id = (select mi_cadena()) and (select soy_oficina()))
  or (producto_id is not null and cadena_id = (select mi_cadena())));

-- Links. Like the badges, only the digest is kept: the link itself exists in the email alone.
create table enlaces (
  huella text primary key check (huella ~ '^[0-9a-f]{64}$'),
  caso_id uuid not null references casos on delete cascade,
  creado_por uuid not null references perfiles,
  creado_at timestamptz not null default now(),
  caduca_at timestamptz not null default now() + interval '30 days',
  anulado_at timestamptz
);
create index enlaces_caso on enlaces (caso_id);
alter table enlaces enable row level security;
revoke all on enlaces from anon, authenticated;
grant all on enlaces to service_role;

/** Boxes a line claims: the missing and the damaged. */
create function reclamadas(l caso_lineas) returns numeric language sql immutable as
$$ select greatest(l.esperado - l.contado, 0) + l.danado $$;

/** What `n` of them come to. Same as `importeAceptado` in reglas.ts. */
create function importe_aceptado(l caso_lineas, n numeric) returns numeric language sql immutable set search_path = public as
$$ select round(l.importe * n / nullif(reclamadas(l), 0), 2) $$;

-- ---------------------------------------------------------------------------
-- The office
-- ---------------------------------------------------------------------------

/** The claim, if whoever asks can decide on it. */
create function caso_mio(caso uuid) returns casos
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); c casos;
begin
  select * into c from casos where id = caso for update;
  if c.id is null or c.cadena_id <> u.cadena_id or u.rol <> 'oficina' then
    raise exception 'caso no encontrado' using errcode = '42501';
  end if;
  return c;
end $$;

create function hay_dudas(c casos) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from lineas where entrega_id = c.entrega_id and contado < esperado and revision is null)
$$;

/** Opens a claim to whoever has the link. The phone makes the code up and sends its digest.
 *  Earlier links still work: they are in emails already sent. */
create function crear_enlace(caso uuid, resumen text) returns void
language plpgsql security definer set search_path = public as $$
declare c casos := caso_mio(caso);
begin
  if c.estado not in ('por_aprobar', 'enviada') then raise exception 'esta reclamación no espera respuesta' using errcode = '22023'; end if;
  if hay_dudas(c) then raise exception 'falta confirmar las diferencias' using errcode = '22023'; end if;
  insert into enlaces (huella, caso_id, creado_por) values (resumen, c.id, auth.uid()) on conflict (huella) do nothing;
  if not found then return; end if;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id) values (c.cadena_id, c.tienda_id, auth.uid(), 'enlace_creado', c.id);
end $$;

/** None of the links sent so far opens the claim any more. */
create function anular_enlaces(caso uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c casos := caso_mio(caso);
begin
  update enlaces set anulado_at = now() where caso_id = c.id and anulado_at is null;
  if not found then return; end if;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id) values (c.cadena_id, c.tienda_id, auth.uid(), 'enlaces_anulados', c.id);
end $$;

/** The office takes what the supplier offers: the claim is now for that much, and still not paid.
 *  `vista` is the answer that was on screen, because they can change it until this moment. */
create function aceptar_respuesta(caso uuid, vista timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare c casos := caso_mio(caso); sin integer;
begin
  if c.estado = 'prometida' and c.respuesta_at = vista then return; end if;
  if c.estado <> 'enviada' or c.respuesta_at is null then raise exception 'no hay ninguna respuesta que aceptar' using errcode = '22023'; end if;
  if c.respuesta_at is distinct from vista then raise exception 'la respuesta ha cambiado' using errcode = '22023'; end if;
  if not exists (select 1 from caso_lineas where caso_id = c.id and aceptada > 0) then
    raise exception 'no aceptan nada' using errcode = '22023';
  end if;
  select count(*) into sin from caso_lineas where caso_id = c.id and aceptada > 0 and importe is null;
  update casos set estado = 'prometida', reclamado = importe, importe = respuesta_importe, sin_precio = sin where id = c.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (c.cadena_id, c.tienda_id, auth.uid(), 'caso_prometida', c.id,
          jsonb_build_object('antes', c.estado, 'reclamado', c.importe, 'aceptado', c.respuesta_importe, 'referencia', c.respuesta_ref));
end $$;

/** The office does not take the answer: the supplier can give another one, starting from this one. */
create function insistir_caso(caso uuid, vista timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare c casos := caso_mio(caso);
begin
  if c.estado = 'enviada' and c.respuesta_at is null and c.insistida_at is not null then return; end if;
  if c.estado <> 'enviada' or c.respuesta_at is null then raise exception 'no hay ninguna respuesta' using errcode = '22023'; end if;
  if c.respuesta_at is distinct from vista then raise exception 'la respuesta ha cambiado' using errcode = '22023'; end if;
  update casos set respuesta_at = null, insistida_at = now() where id = c.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (c.cadena_id, c.tienda_id, auth.uid(), 'caso_insistida', c.id, jsonb_build_object('ofrecian', c.respuesta_importe));
end $$;

/** As before, and now a claim that starts over forgets the answer and closes its links. */
create or replace function mover_caso(caso uuid, a text, texto_asunto text default null, texto_cuerpo text default null, ref_abono text default null)
returns void language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); c casos := caso_mio(caso);
begin
  -- The supplier answered before anybody said it was sent (see `responder_enlace`).
  if a = 'enviada' and c.estado = 'enviada' then return; end if;
  if not (case c.estado
    when 'por_aprobar' then a in ('enviada', 'descartada')
    when 'enviada' then a in ('prometida', 'rechazada', 'cobrada', 'descartada')
    when 'prometida' then a in ('cobrada', 'rechazada')
    when 'rechazada' then a in ('por_aprobar', 'descartada')
    else false end) then
    raise exception 'de % no se pasa a %', c.estado, a using errcode = '22023';
  end if;
  if a = 'enviada' and hay_dudas(c) then
    raise exception 'falta confirmar las diferencias' using errcode = '22023';
  end if;
  if a = 'cobrada' and trim(coalesce(ref_abono, '')) = '' then
    raise exception 'falta la referencia del abono' using errcode = '22023';
  end if;
  update casos set estado = a,
    asunto = coalesce(texto_asunto, asunto), cuerpo = coalesce(texto_cuerpo, cuerpo),
    enviada_at = case when a = 'enviada' then now() else enviada_at end,
    aprobada_por = case when a = 'enviada' then u.id else aprobada_por end,
    abono = coalesce(ref_abono, abono)
  where id = c.id;
  if a = 'por_aprobar' then
    update casos set importe = coalesce(reclamado, importe), reclamado = null, respuesta_at = null, respuesta_de = '', respuesta_como = null,
      respuesta_ref = '', respuesta_importe = null, insistida_at = null,
      sin_precio = (select count(*) from caso_lineas where caso_id = c.id and caso_lineas.importe is null)
    where id = c.id;
    update caso_lineas set aceptada = null, motivo = '' where caso_id = c.id;
    update enlaces set anulado_at = now() where caso_id = c.id and anulado_at is null;
  end if;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (c.cadena_id, c.tienda_id, u.id, 'caso_' || a, c.id,
          jsonb_build_object('antes', c.estado, 'asunto', texto_asunto, 'cuerpo', texto_cuerpo, 'abono', ref_abono));
end $$;

-- ---------------------------------------------------------------------------
-- The supplier, through the `respuesta` function (service role only)
-- ---------------------------------------------------------------------------

/** The claim a link opens. A claim being written again, or whose figures changed, opens to nobody. */
create function caso_de_enlace(resumen text) returns casos
language sql stable security definer set search_path = public as $$
  select c.* from enlaces e join casos c on c.id = e.caso_id
  where e.huella = resumen and e.anulado_at is null and e.caduca_at > now() and c.estado <> 'por_redactar'
$$;

/** What the supplier sees: their claim, and nobody's name. Null when the link is no good. */
create function ver_enlace(resumen text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c casos := caso_de_enlace(resumen);
begin
  if c.id is null then return null; end if;
  return (
    select jsonb_build_object(
      'caso', c.id, 'cadena_id', c.cadena_id, 'tienda_id', c.tienda_id,
      'cadena', k.nombre, 'tienda', t.nombre, 'proveedor', e.proveedor, 'numero', e.numero, 'recibida_at', e.cerrada_at,
      'lineas_albaran', (select count(*) from lineas where entrega_id = e.id),
      'estado', case
        when c.estado in ('por_aprobar', 'enviada') then case when c.respuesta_at is null then 'abierta' else 'respondida' end
        when c.estado = 'prometida' then 'aceptada'
        else c.estado end,
      'insistida', c.insistida_at is not null and c.respuesta_at is null,
      'importe', coalesce(c.reclamado, c.importe),
      -- What the chain settled for, if it took the answer.
      'pactado', case when c.reclamado is not null then c.importe end,
      'respuesta', case when c.respuesta_importe is not null then jsonb_build_object(
        'at', c.respuesta_at, 'de', c.respuesta_de, 'como', c.respuesta_como, 'ref', c.respuesta_ref, 'importe', c.respuesta_importe) end,
      'lineas', (
        select jsonb_agg(jsonb_build_object('linea_id', cl.linea_id, 'nombre', cl.nombre, 'unidad', cl.unidad, 'lote', l.lote, 'esperado', cl.esperado,
          'contado', cl.contado, 'danado', cl.danado, 'importe', cl.importe, 'aceptada', cl.aceptada, 'motivo', cl.motivo) order by l.orden)
        from caso_lineas cl join lineas l on l.id = cl.linea_id where cl.caso_id = c.id),
      'fotos', (
        select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'tipo', f.tipo, 'linea_id', f.linea_id, 'ruta', f.ruta)), '[]') from fotos f
        where f.caso_id = c.id or (f.entrega_id = e.id and (f.tipo = 'albaran'
          or (f.tipo = 'incidencia' and f.linea_id in (select linea_id from caso_lineas where caso_id = c.id))))))
    from entregas e join cadenas k on k.id = c.cadena_id join tiendas t on t.id = c.tienda_id
    where e.id = c.entrega_id);
end $$;

/** Keeps the answer, or changes it while the office has not taken it. Safe to repeat.
 *  p: {de, como, ref, lineas: [{linea_id, aceptada, motivo}], fotos: [{id, ruta}]} */
create function responder_enlace(resumen text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c casos := caso_de_enlace(resumen); quien uuid; total numeric; guardada jsonb;
begin
  if c.id is null then raise exception 'enlace no válido' using errcode = '42501'; end if;
  select * into c from casos where id = c.id for update;
  if c.estado not in ('por_aprobar', 'enviada') then raise exception 'ya no admite respuesta' using errcode = '22023'; end if;
  if trim(coalesce(p->>'de', '')) = '' then raise exception 'falta quién responde' using errcode = '22023'; end if;
  -- Every line of the claim, once, and nothing else.
  if (select array_agg(linea_id order by linea_id) from caso_lineas where caso_id = c.id)
     is distinct from (select array_agg((x->>'linea_id')::uuid order by (x->>'linea_id')::uuid) from jsonb_array_elements(p->'lineas') x) then
    raise exception 'faltan líneas' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p->'lineas') x join caso_lineas l on l.caso_id = c.id and l.linea_id = (x->>'linea_id')::uuid
    where x->>'aceptada' is null or (x->>'aceptada')::numeric not between 0 and reclamadas(l)
      or ((x->>'aceptada')::numeric < reclamadas(l) and trim(coalesce(x->>'motivo', '')) = '')) then
    raise exception 'falta la cantidad o el motivo' using errcode = '22023';
  end if;
  if (select count(*) from fotos where caso_id = c.id)
     + (select count(*) from jsonb_array_elements(coalesce(p->'fotos', '[]')) f where not exists (select 1 from fotos where id = (f->>'id')::uuid)) > 6 then
    raise exception 'demasiadas fotos' using errcode = '22023';
  end if;

  -- Whoever has the link got the email, even if nobody said it was sent.
  if c.estado = 'por_aprobar' then
    select creado_por into quien from enlaces where huella = resumen;
    update casos set estado = 'enviada', enviada_at = now(), aprobada_por = quien where id = c.id;
    insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, motivo)
    values (c.cadena_id, c.tienda_id, quien, 'caso_enviada', c.id, 'El proveedor ha respondido desde el enlace');
  end if;

  update caso_lineas l set aceptada = (x->>'aceptada')::numeric,
    motivo = case when (x->>'aceptada')::numeric < reclamadas(l) then trim(x->>'motivo') else '' end
  from jsonb_array_elements(p->'lineas') x
  where l.caso_id = c.id and l.linea_id = (x->>'linea_id')::uuid;
  select coalesce(sum(importe_aceptado(l, l.aceptada)), 0) into total from caso_lineas l where l.caso_id = c.id;
  update casos set respuesta_at = clock_timestamp(), respuesta_de = trim(p->>'de'), respuesta_importe = total,
    respuesta_como = case when exists (select 1 from caso_lineas where caso_id = c.id and aceptada > 0) then p->>'como' end,
    respuesta_ref = case when exists (select 1 from caso_lineas where caso_id = c.id and aceptada > 0) then trim(coalesce(p->>'ref', '')) else '' end
  where id = c.id;
  insert into fotos (id, cadena_id, caso_id, tipo, ruta)
  select (f->>'id')::uuid, c.cadena_id, c.id, 'respuesta', f->>'ruta' from jsonb_array_elements(coalesce(p->'fotos', '[]')) f
  on conflict (id) do nothing;

  select jsonb_build_object('importe', total, 'de', trim(p->>'de'), 'como', p->>'como', 'ref', p->>'ref', 'lineas', p->'lineas', 'fotos', p->'fotos') into guardada;
  insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo, datos)
  values (c.cadena_id, c.tienda_id, 'caso_respondida', c.id, 'Respuesta del proveedor', guardada);
end $$;

revoke execute on function reclamadas(caso_lineas), importe_aceptado(caso_lineas, numeric), caso_mio(uuid), hay_dudas(casos),
  crear_enlace(uuid, text), anular_enlaces(uuid), aceptar_respuesta(uuid, timestamptz), insistir_caso(uuid, timestamptz),
  caso_de_enlace(text), ver_enlace(text), responder_enlace(text, jsonb) from public, anon, authenticated;
grant execute on function crear_enlace(uuid, text), anular_enlaces(uuid), aceptar_respuesta(uuid, timestamptz), insistir_caso(uuid, timestamptz) to authenticated;
grant execute on function ver_enlace(text), responder_enlace(text, jsonb) to service_role;
