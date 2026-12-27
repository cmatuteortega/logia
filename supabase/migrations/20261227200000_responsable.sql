-- What the office can change by itself: the rules of its chain, and who works in its stores.

-- ---------------------------------------------------------------------------
-- The rules, one set per chain. Same defaults and limits as `AJUSTES` and `LIMITES` in reglas.ts
-- ---------------------------------------------------------------------------

alter table cadenas
  -- How much the agent asks for on a delivery.
  add column control text not null default 'normal' check (control in ('poco', 'normal', 'mucho')),
  -- Breakages of up to this many boxes are approved without anybody looking at them.
  add column rotura_sola integer not null default 0 check (rotura_sola between 0 and 10),
  add column caducidad_dias integer not null default 2 check (caducidad_dias between 1 and 7),
  add column caducidad_tareas integer not null default 5 check (caducidad_tareas between 0 and 15),
  -- Four days: the shortest term the plan found for packed goods (art. 336 C. Comercio).
  add column reclamar_dias integer not null default 4 check (reclamar_dias between 1 and 15),
  add column subida_pct integer not null default 2 check (subida_pct between 1 and 25);

/** Changes only what comes in `p`, so two people touching different rules do not undo each other. */
create function guardar_ajustes(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); antes cadenas; ahora cadenas;
begin
  if u.rol <> 'oficina' then raise exception 'solo la oficina' using errcode = '42501'; end if;
  select * into antes from cadenas where id = u.cadena_id for update;
  update cadenas set
    control = coalesce(p->>'control', control),
    rotura_sola = coalesce((p->>'rotura_sola')::integer, rotura_sola),
    caducidad_dias = coalesce((p->>'caducidad_dias')::integer, caducidad_dias),
    caducidad_tareas = coalesce((p->>'caducidad_tareas')::integer, caducidad_tareas),
    reclamar_dias = coalesce((p->>'reclamar_dias')::integer, reclamar_dias),
    subida_pct = coalesce((p->>'subida_pct')::integer, subida_pct)
  where id = u.cadena_id returning * into ahora;
  if ahora is not distinct from antes then return; end if;
  insert into hechos (cadena_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.id, 'ajustes', u.cadena_id, jsonb_build_object('antes', to_jsonb(antes), 'ahora', to_jsonb(ahora)));
end $$;

-- ---------------------------------------------------------------------------
-- People: whoever leaves keeps their name in the history and loses everything else
-- ---------------------------------------------------------------------------

alter table perfiles add column activo boolean not null default true;

create or replace function mi_cadena() returns uuid language sql stable security definer set search_path = public as
$$ select cadena_id from perfiles where id = auth.uid() and activo $$;

create or replace function veo_tienda(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles p join tiendas s on s.cadena_id = p.cadena_id
    where p.id = auth.uid() and p.activo and s.id = t and (p.rol = 'oficina' or p.tienda_id = t)
  )
$$;

create or replace function soy_oficina() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select rol = 'oficina' from perfiles where id = auth.uid() and activo), false) $$;

create or replace function yo() returns perfiles language plpgsql stable security definer set search_path = public as $$
declare p perfiles;
begin
  select * into p from perfiles where id = auth.uid() and activo;
  if p.id is null then raise exception 'sin perfil' using errcode = '42501'; end if;
  return p;
end $$;

/** Who can sign in today, and since when the badge they carry works. */
create function equipo() returns table (id uuid, nombre text, oficina boolean, tienda_id uuid, tarjeta_desde timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.rol = 'oficina', p.tienda_id,
         (select max(t.creada_at) from tarjetas t where t.perfil_id = p.id and t.activa)
  from perfiles p
  where soy_oficina() and p.cadena_id = mi_cadena() and p.activo
  order by p.rol, lower(p.nombre)
$$;

/** Somebody of a store of this chain. Office accounts have a password and are not managed here. */
create function de_mi_equipo(persona uuid) returns perfiles
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); p perfiles;
begin
  select * into p from perfiles where id = persona for update;
  if u.rol <> 'oficina' or p.id is null or p.cadena_id <> u.cadena_id or p.rol <> 'tienda' then
    raise exception 'persona no encontrada' using errcode = '42501';
  end if;
  return p;
end $$;

/** Replaces the badge: the previous one stops working at once. The phone keeps the code and only
 *  sends its digest. */
create function nueva_tarjeta(persona uuid, resumen text) returns void
language plpgsql security definer set search_path = public as $$
declare p perfiles := de_mi_equipo(persona);
begin
  if not p.activo then raise exception 'persona no encontrada' using errcode = '42501'; end if;
  if resumen !~ '^[0-9a-f]{64}$' then raise exception 'tarjeta no válida' using errcode = '22023'; end if;
  insert into tarjetas (huella, perfil_id) values (resumen, p.id) on conflict (huella) do nothing;
  if not found then return; end if;
  update tarjetas set activa = false where perfil_id = p.id and huella <> resumen;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id)
  values (p.cadena_id, p.tienda_id, auth.uid(), 'tarjeta_nueva', p.id);
end $$;

create function dar_de_baja(persona uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p perfiles := de_mi_equipo(persona);
begin
  if not p.activo then return; end if;
  update perfiles set activo = false where id = p.id;
  update tarjetas set activa = false where perfil_id = p.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id)
  values (p.cadena_id, p.tienda_id, auth.uid(), 'persona_baja', p.id);
end $$;

/** The account behind `persona` has to exist already, and only the `equipo` function can create
 *  one. `quien` is whoever asked for it. Repeating it changes nothing. */
create function alta_persona(quien uuid, persona uuid, nombre_persona text, en_tienda uuid, resumen text) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles; nom text := trim(coalesce(nombre_persona, ''));
begin
  select * into u from perfiles where id = quien and activo and rol = 'oficina';
  if u.id is null or not exists (select 1 from tiendas where id = en_tienda and cadena_id = u.cadena_id) then
    raise exception 'tienda no encontrada' using errcode = '42501';
  end if;
  if length(nom) not between 1 and 80 or resumen !~ '^[0-9a-f]{64}$' then
    raise exception 'datos no válidos' using errcode = '22023';
  end if;
  insert into perfiles (id, cadena_id, tienda_id, nombre, rol) values (persona, u.cadena_id, en_tienda, nom, 'tienda')
  on conflict (id) do nothing;
  if not found then return; end if;
  insert into tarjetas (huella, perfil_id) values (resumen, persona);
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, en_tienda, u.id, 'persona_alta', persona, jsonb_build_object('nombre', nom));
end $$;

revoke execute on function guardar_ajustes(jsonb), equipo(), de_mi_equipo(uuid), nueva_tarjeta(uuid, text), dar_de_baja(uuid),
  alta_persona(uuid, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function guardar_ajustes(jsonb), equipo(), nueva_tarjeta(uuid, text), dar_de_baja(uuid) to authenticated;
grant execute on function alta_persona(uuid, uuid, text, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- The same functions as before, now reading the rules of the chain
-- ---------------------------------------------------------------------------

/** Opens or refreshes the claim of a closed delivery with what counts today: the reviewed
 *  figures where someone reviewed them, the first count elsewhere. */
create or replace function poner_caso(e entregas) returns void
language plpgsql security definer set search_path = public as $$
declare c casos; total numeric; faltan_precios integer; antes jsonb; ahora jsonb;
begin
  select * into c from casos where entrega_id = e.id for update;
  -- Once sent, the supplier has those figures: they no longer move.
  if c.id is not null and c.estado not in ('por_redactar', 'por_aprobar') then return; end if;
  if c.id is null then
    if not exists (select 1 from lineas where entrega_id = e.id
                   and (coalesce(revisado, contado) < esperado or coalesce(danado_revisado, danado) > 0)) then return; end if;
    insert into casos (cadena_id, tienda_id, entrega_id, proveedor_id, plazo)
    values (e.cadena_id, e.tienda_id, e.id, e.proveedor_id, (e.cerrada_at at time zone 'Europe/Madrid')::date
      + (select reclamar_dias from cadenas where id = e.cadena_id))
    returning * into c;
    insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo, datos)
    values (e.cadena_id, e.tienda_id, 'caso_abierto', c.id, 'La entrega se cerró con faltas o daños', jsonb_build_object('entrega', e.id));
  end if;

  select jsonb_agg(jsonb_build_array(linea_id, contado, danado) order by linea_id) into antes from caso_lineas where caso_id = c.id;
  delete from caso_lineas where caso_id = c.id;
  insert into caso_lineas
  select c.id, l.id, l.cadena_id, l.nombre, l.unidad, l.esperado, f.contado, f.danado,
         round((greatest(l.esperado - f.contado, 0) + f.danado) * coste_caja(l.esperado, l.precio, l.importe), 2)
  from lineas l
  -- Damage without a count means everything else was there.
  cross join lateral (select coalesce(l.revisado, l.contado, l.esperado) as contado, coalesce(l.danado_revisado, l.danado) as danado) f
  where l.entrega_id = e.id and (f.contado < l.esperado or f.danado > 0);
  select jsonb_agg(jsonb_build_array(linea_id, contado, danado) order by linea_id),
         coalesce(sum(importe), 0), count(*) filter (where importe is null)
    into ahora, total, faltan_precios from caso_lineas where caso_id = c.id;

  if ahora is null then
    insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, motivo)
    values (e.cadena_id, e.tienda_id, auth.uid(), 'caso_descartada', c.id, 'Al revisarla no quedaba nada que reclamar');
  end if;
  update casos set importe = total, sin_precio = faltan_precios,
    version = version + (ahora is distinct from antes)::integer,
    -- With other figures the old draft is worthless: the agent writes it again.
    estado = case when ahora is null then 'descartada' when ahora is distinct from antes then 'por_redactar' else estado end
  where id = c.id;
end $$;

create or replace function revisar_precios(e entregas) returns void
language plpgsql security definer set search_path = public as $$
declare l record; antes numeric; ahora numeric; k text; tope numeric;
begin
  if e.proveedor_id is null then return; end if;
  select 1 + subida_pct / 100.0 into tope from cadenas where id = e.cadena_id;
  for l in select * from lineas where entrega_id = e.id order by orden loop
    ahora := coste_caja(l.esperado, l.precio, l.importe);
    if ahora is null or ahora = 0 then continue; end if;
    k := coalesce(nullif(l.ean, ''), lower(l.nombre));
    select coste into antes from costes_proveedor where proveedor_id = e.proveedor_id and clave = k;
    if antes is not null and ahora > antes * tope then
      insert into subidas_precio (cadena_id, entrega_id, linea_id, nombre, antes, ahora)
      values (e.cadena_id, e.id, l.id, l.nombre, antes, ahora);
    end if;
    insert into costes_proveedor (proveedor_id, clave, cadena_id, nombre, coste)
    values (e.proveedor_id, k, e.cadena_id, l.nombre, ahora)
    on conflict (proveedor_id, clave) do update set coste = excluded.coste, nombre = excluded.nombre, visto_at = now();
  end loop;
end $$;

create or replace function guardar_rotura(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); ent uuid := (p->>'entrega_id')::uuid; tope integer;
begin
  if u.tienda_id is null then raise exception 'solo una tienda registra roturas' using errcode = '42501'; end if;
  if ent is not null and not exists (select 1 from entregas where id = ent and tienda_id = u.tienda_id) then
    raise exception 'entrega no encontrada' using errcode = '42501';
  end if;
  insert into roturas (id, cadena_id, tienda_id, origen, producto_id, entrega_id, linea_id, nombre, motivo, cajas, observaciones, creada_por, ocurrida_at)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, p->>'origen',
          -- A breakage about a whole delivery names the note, not a product.
          case when coalesce((p->>'es_producto')::boolean, true)
            then resolver_producto(u.cadena_id, (p->>'producto_id')::uuid, p->>'ean', p->>'nombre') end,
          ent, (p->>'linea_id')::uuid, p->>'nombre', p->>'motivo', (p->>'cajas')::numeric, coalesce(p->>'observaciones', ''),
          u.id, (p->>'ocurrida_at')::timestamptz)
  on conflict (id) do nothing;
  if not found then return; end if;
  perform guardar_fotos(p->'fotos', u.cadena_id, u.tienda_id, rotura => (p->>'id')::uuid);
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'rotura', (p->>'id')::uuid, p);

  select rotura_sola into tope from cadenas where id = u.cadena_id;
  if (p->>'cajas')::numeric > tope then return; end if;
  -- Nobody decided: the rule did, and the history says which one.
  update roturas set estado = 'aprobada', decidida_at = now() where id = (p->>'id')::uuid;
  insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo)
  values (u.cadena_id, u.tienda_id, 'rotura_aprobada', (p->>'id')::uuid, 'Se aprueban solas hasta ' || tope || case tope when 1 then ' caja' else ' cajas' end);
end $$;

/** Who usually comes on a day like today and has not come yet, from the store's own history. */
create or replace function entregas_esperadas() returns table (proveedor text, veces integer, semanas integer, hora text, lineas integer)
language sql stable security definer set search_path = public as $$
  with hoy as (select (now() at time zone 'Europe/Madrid')::date as d),
  hist as (
    select e.proveedor_id, e.proveedor, e.iniciada_at at time zone 'Europe/Madrid' as t,
           (select count(*) from lineas l where l.entrega_id = e.id) as n
    from entregas e
    where e.tienda_id = (select tienda_id from perfiles where id = auth.uid() and activo)
      and e.proveedor_id is not null and e.iniciada_at > now() - interval '57 days'
  ), ventana as (select greatest(1, ((select d from hoy) - min(t)::date) / 7) as n from hist)
  select max(h.proveedor), count(distinct h.t::date)::integer, max(v.n)::integer,
         to_char('2000-01-01'::timestamp + percentile_cont(0.5) within group (order by h.t::time - time '00:00'), 'HH24:MI'),
         round(percentile_cont(0.5) within group (order by h.n))::integer
  from hist h, ventana v, hoy
  where h.t::date < hoy.d and extract(isodow from h.t) = extract(isodow from hoy.d)
    and not exists (select 1 from hist x where x.proveedor_id = h.proveedor_id and x.t::date = hoy.d)
  group by h.proveedor_id
  having count(distinct h.t::date) >= 2 and count(distinct h.t::date) * 2 >= max(v.n)
  order by 4
$$;

/** Picks what each store should look at today: the closest to expiry first and then the
 *  most valuable, as far ahead and as many as its chain wants. Repeating it on the same day adds nothing. */
create or replace function preparar_dia() returns integer
language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date; n integer;
begin
  with candidatos as (
    select l.*, e.tienda_id, k.caducidad_tareas, row_number() over (
        partition by e.tienda_id order by l.caducidad, l.importe desc nulls last, l.id) as puesto
    from lineas l join entregas e on e.id = l.entrega_id join cadenas k on k.id = l.cadena_id
    where e.estado = 'cerrada' and l.caducidad between hoy and hoy + k.caducidad_dias
      and coalesce(l.revisado, l.contado, 0) - coalesce(l.danado_revisado, l.danado) > 0
      -- Settled lots do not come back: someone already said there are none left, or acted on them.
      and not exists (select 1 from tareas t where t.linea_id = l.id
                      and (t.dia = hoy or t.quedan = 0 or t.accion in ('donar', 'tirar')))
  ), nuevas as (
    insert into tareas (cadena_id, tienda_id, linea_id, producto_id, dia, producto, motivo, caducidad)
    select c.cadena_id, c.tienda_id, c.id, c.producto_id, hoy, c.nombre,
           case c.caducidad - hoy when 0 then 'Caduca hoy' when 1 then 'Caduca mañana' else 'Caduca en ' || (c.caducidad - hoy) || ' días' end
             || case when c.lote <> '' then ' · lote ' || c.lote else '' end,
           c.caducidad
    from candidatos c
    where c.puesto <= c.caducidad_tareas - (select count(*) from tareas t where t.tienda_id = c.tienda_id and t.dia = hoy)
    on conflict (linea_id, dia) do nothing
    returning *
  ), registro as (
    insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo)
    select cadena_id, tienda_id, 'tarea_creada', id, motivo from nuevas
  )
  select count(*) into n from nuevas;
  return n;
end $$;
