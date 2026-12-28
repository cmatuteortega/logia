-- The day to day of the store: dates that are followed to the end, whoever runs a store, the note
-- one shift leaves to the next, what the note charges in taxes, and what all of it comes to in euros.

-- ---------------------------------------------------------------------------
-- Who: somebody in charge of one store, between its staff and the office
-- ---------------------------------------------------------------------------

alter table perfiles drop constraint perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check check (rol in ('tienda', 'encargado', 'oficina'));

alter table cadenas
  -- Who settles a difference. Everybody by default, as until now: a chain may have nobody in charge.
  add column revisa text not null default 'todos' check (revisa in ('todos', 'encargado')),
  -- What a lot is marked down when nobody says otherwise, in %.
  add column descuento integer not null default 30 check (descuento between 5 and 80);

create or replace function guardar_ajustes(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); antes cadenas; ahora cadenas;
begin
  if u.rol <> 'oficina' then raise exception 'solo la oficina' using errcode = '42501'; end if;
  select * into antes from cadenas where id = u.cadena_id for update;
  update cadenas set
    control = coalesce(p->>'control', control),
    revisa = coalesce(p->>'revisa', revisa),
    rotura_sola = coalesce((p->>'rotura_sola')::integer, rotura_sola),
    caducidad_dias = coalesce((p->>'caducidad_dias')::integer, caducidad_dias),
    caducidad_tareas = coalesce((p->>'caducidad_tareas')::integer, caducidad_tareas),
    descuento = coalesce((p->>'descuento')::integer, descuento),
    reclamar_dias = coalesce((p->>'reclamar_dias')::integer, reclamar_dias),
    subida_pct = coalesce((p->>'subida_pct')::integer, subida_pct)
  where id = u.cadena_id returning * into ahora;
  if ahora is not distinct from antes then return; end if;
  insert into hechos (cadena_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.id, 'ajustes', u.cadena_id, jsonb_build_object('antes', to_jsonb(antes), 'ahora', to_jsonb(ahora)));
end $$;

drop function equipo();
create function equipo() returns table (id uuid, nombre text, oficina boolean, tienda_id uuid, tarjeta_desde timestamptz, encargado boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.rol = 'oficina', p.tienda_id,
         (select max(t.creada_at) from tarjetas t where t.perfil_id = p.id and t.activa), p.rol = 'encargado'
  from perfiles p
  where soy_oficina() and p.cadena_id = mi_cadena() and p.activo
  order by p.rol, lower(p.nombre)
$$;

create or replace function de_mi_equipo(persona uuid) returns perfiles
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); p perfiles;
begin
  select * into p from perfiles where id = persona for update;
  if u.rol <> 'oficina' or p.id is null or p.cadena_id <> u.cadena_id or p.rol = 'oficina' then
    raise exception 'persona no encontrada' using errcode = '42501';
  end if;
  return p;
end $$;

drop function alta_persona(uuid, uuid, text, uuid, text);
create function alta_persona(quien uuid, persona uuid, nombre_persona text, en_tienda uuid, resumen text, con_rol text default 'tienda') returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles; nom text := trim(coalesce(nombre_persona, ''));
begin
  select * into u from perfiles where id = quien and activo and rol = 'oficina';
  if u.id is null or not exists (select 1 from tiendas where id = en_tienda and cadena_id = u.cadena_id) then
    raise exception 'tienda no encontrada' using errcode = '42501';
  end if;
  if length(nom) not between 1 and 80 or resumen !~ '^[0-9a-f]{64}$' or con_rol not in ('tienda', 'encargado') then
    raise exception 'datos no válidos' using errcode = '22023';
  end if;
  insert into perfiles (id, cadena_id, tienda_id, nombre, rol) values (persona, u.cadena_id, en_tienda, nom, con_rol)
  on conflict (id) do nothing;
  if not found then return; end if;
  insert into tarjetas (huella, perfil_id) values (resumen, persona);
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, en_tienda, u.id, 'persona_alta', persona, jsonb_build_object('nombre', nom, 'rol', con_rol));
end $$;

/** The office puts somebody in charge of their store, or back with the rest. Same badge. */
create function cambiar_rol(persona uuid, a text) returns void
language plpgsql security definer set search_path = public as $$
declare p perfiles := de_mi_equipo(persona);
begin
  if not p.activo then raise exception 'persona no encontrada' using errcode = '42501'; end if;
  if a is null or a not in ('tienda', 'encargado') then raise exception 'puesto no válido' using errcode = '22023'; end if;
  if p.rol = a then return; end if;
  update perfiles set rol = a where id = p.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (p.cadena_id, p.tienda_id, auth.uid(), 'persona_rol', p.id, jsonb_build_object('antes', p.rol, 'ahora', a));
end $$;

create or replace function revisar_linea(linea uuid, resultado text, hay numeric default null, rotas numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); l lineas; e entregas; nuevo numeric; mal numeric;
begin
  select * into l from lineas where id = linea for update;
  select * into e from entregas where id = l.entrega_id;
  if e.id is null or not veo_tienda(e.tienda_id) then raise exception 'línea no encontrada' using errcode = '42501'; end if;
  if l.revision is not null then return; end if;
  if u.rol = 'tienda' and (select revisa from cadenas where id = u.cadena_id) = 'encargado' then
    raise exception 'las diferencias las decide el encargado' using errcode = '42501';
  end if;
  if e.estado <> 'cerrada' or l.contado is null or l.contado = l.esperado then
    raise exception 'no hay ninguna diferencia que revisar' using errcode = '22023';
  end if;
  nuevo := case resultado
    when 'corregida' then hay
    when 'rotura' then least(l.esperado, l.contado + rotas)
    else l.contado end;
  if nuevo is null then raise exception 'falta la cantidad' using errcode = '22023'; end if;
  mal := case resultado when 'rotura' then l.danado + (nuevo - l.contado) else least(l.danado, nuevo) end;
  update lineas set revision = resultado, revisado = nuevo, danado_revisado = mal, revisada_por = u.id, revisada_at = now()
  where id = linea;
  update entregas set cambiada_at = now() where id = e.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (e.cadena_id, e.tienda_id, u.id, 'linea_revisada', linea,
          jsonb_build_object('entrega', e.id, 'resultado', resultado, 'contado', l.contado, 'revisado', nuevo, 'danado', mal));
  perform poner_caso(e);
end $$;

/** The office decides on any; whoever runs a store, on those of their store that somebody else recorded. */
create or replace function decidir_rotura(rotura uuid, aprobar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); r roturas;
begin
  select * into r from roturas where id = rotura for update;
  if r.id is null or r.cadena_id <> u.cadena_id
     or not (u.rol = 'oficina' or (u.rol = 'encargado' and r.tienda_id = u.tienda_id and r.creada_por <> u.id)) then
    raise exception 'rotura no encontrada' using errcode = '42501';
  end if;
  if r.estado <> 'pendiente' then return; end if;
  update roturas set estado = case when aprobar then 'aprobada' else 'rechazada' end,
    decidida_por = u.id, decidida_at = now(), cambiada_at = now() where id = rotura;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id)
  values (r.cadena_id, r.tienda_id, u.id, case when aprobar then 'rotura_aprobada' else 'rotura_rechazada' end, r.id);
end $$;

-- ---------------------------------------------------------------------------
-- Dates: a lot is followed until somebody says what became of it
-- ---------------------------------------------------------------------------

/* The first date of a line stays in the line. Here go the others that came in the same line, and the
   ones somebody read on a shelf, which have no line. */
create table lotes (
  id uuid primary key, -- set by the phone
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  linea_id uuid references lineas on delete cascade,
  producto_id uuid references productos,
  nombre text not null,
  lote text not null default '',
  caducidad date not null,
  uds_caja numeric(12, 3) check (uds_caja > 0),
  -- How many came with this date, or how many were on the shelf when it was read.
  cuantas numeric(12, 3) not null check (cuantas > 0),
  en text not null default 'cajas' check (en in ('cajas', 'uds')),
  creado_por uuid not null references perfiles,
  ocurrido_at timestamptz not null,
  cambiada_at timestamptz not null default now(),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);
create index lotes_linea on lotes (linea_id);
create index lotes_producto on lotes (producto_id);
create index lotes_cambiada on lotes (cadena_id, cambiada_at);
create index lineas_caducidad on lineas (caducidad) where caducidad is not null;

alter table recuentos add column en text not null default 'cajas' check (en in ('cajas', 'uds'));

alter table tareas
  alter column linea_id drop not null,
  add column lote_id uuid references lotes on delete cascade,
  add column en text not null default 'cajas' check (en in ('cajas', 'uds')),
  add column uds_caja numeric(12, 3) check (uds_caja > 0),
  add column descuento integer check (descuento between 1 and 95),
  -- False when nobody asked: a person said it by themselves.
  add column pedida boolean not null default true,
  -- Set by the phone, so the same answer sent twice counts once.
  add column respuesta_id uuid unique,
  add column cambiada_at timestamptz not null default now(),
  add constraint tareas_un_lote check (num_nonnulls(linea_id, lote_id) = 1),
  drop constraint tareas_linea_id_dia_key;
-- One question a day per lot; answers, as many as people give.
create unique index tareas_pendiente on tareas (coalesce(lote_id, linea_id), dia) where estado = 'pendiente';
create index tareas_lote on tareas (coalesce(lote_id, linea_id), hecha_at);
create index tareas_cambiada on tareas (cadena_id, cambiada_at);

alter table lotes enable row level security;
create policy leer on lotes for select to authenticated using (veo_tienda(tienda_id));
revoke all on lotes from anon, authenticated;
grant select on lotes to authenticated;
grant all on lotes to service_role;

/* Every lot nobody has settled, with the last thing said about it. Expired ones stay: that nobody
   answered does not mean that they left the shelf. Same rules as `lotesDe` in logica.ts. */
create view lotes_vivos with (security_invoker = true) as
with todos as (
  select l.cadena_id, e.tienda_id, l.id as linea_id, null::uuid as lote_id, l.producto_id, l.nombre, l.lote, l.caducidad, l.uds_caja,
         -- A line nobody checked came as the note says.
         coalesce(l.revisado, l.contado, l.esperado) - coalesce(l.danado_revisado, l.danado)
           - coalesce((select sum(x.cuantas) from lotes x where x.linea_id = l.id), 0) as cuantas,
         'cajas'::text as en, l.importe
  from lineas l join entregas e on e.id = l.entrega_id
  where e.estado = 'cerrada' and l.caducidad is not null
  union all
  select x.cadena_id, x.tienda_id, null, x.id, x.producto_id, x.nombre, x.lote, x.caducidad, x.uds_caja, x.cuantas, x.en, l.importe
  from lotes x left join lineas l on l.id = x.linea_id left join entregas e on e.id = l.entrega_id
  where x.linea_id is null or e.estado = 'cerrada'
)
select t.*, u.quedan, u.en as quedan_en, u.accion, u.descuento, u.hecha_at
from todos t
left join lateral (
  select k.quedan, k.en, k.accion, k.descuento, k.hecha_at from tareas k
  where coalesce(k.lote_id, k.linea_id) = coalesce(t.lote_id, t.linea_id) and k.quedan is not null
  order by k.hecha_at desc limit 1
) u on true
where t.cuantas > 0 and not coalesce(
  u.quedan = 0 or u.accion in ('donar', 'tirar')
  -- Left there after its date: it was a "best before", and somebody said so.
  or (u.accion = 'nada' and (u.hecha_at at time zone 'Europe/Madrid')::date > t.caducidad), false);
revoke all on lotes_vivos from anon, authenticated;
grant select on lotes_vivos to authenticated, service_role;

/** "12 uds", "1 caja", "0,5 cajas". */
create function medida(n numeric, en text) returns text language sql immutable set search_path = public as $$
  select replace(trim_scale(n)::text, '.', ',') || case when en = 'uds' then case when n = 1 then ' ud' else ' uds' end
                                                        when n = 1 then ' caja' else ' cajas' end
$$;

/** Picks what each store should look at today, as many as its chain wants. What has already expired
 *  and what is about to take turns, so one never hides the other. Repeating it adds nothing. */
create or replace function preparar_dia() returns integer
language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date; n integer;
begin
  with vivos as (
    select v.*, k.caducidad_tareas, v.caducidad < hoy as pasado
    from lotes_vivos v join cadenas k on k.id = v.cadena_id
    where v.caducidad <= hoy + k.caducidad_dias
      -- A week later it was sold or somebody found it, unless they said that some were left.
      and (v.caducidad >= hoy - 7 or v.quedan > 0)
      and not exists (select 1 from tareas t where coalesce(t.lote_id, t.linea_id) = coalesce(v.lote_id, v.linea_id) and t.dia = hoy)
  ), turnos as (
    select v.*, row_number() over (partition by v.tienda_id, v.pasado order by
        case when v.pasado then (v.quedan is null)::integer end,
        case when v.pasado then hoy - v.caducidad else v.caducidad - hoy end,
        v.importe desc nulls last, coalesce(v.lote_id, v.linea_id)) as turno
    from vivos v
  ), candidatos as (
    select t.*, row_number() over (partition by t.tienda_id order by t.turno, t.pasado desc) as puesto from turnos t
  ), nuevas as (
    insert into tareas (cadena_id, tienda_id, linea_id, lote_id, producto_id, dia, producto, uds_caja, motivo, caducidad)
    select c.cadena_id, c.tienda_id, c.linea_id, c.lote_id, c.producto_id, hoy, c.nombre, c.uds_caja,
           case c.caducidad - hoy when 0 then 'Caduca hoy' when 1 then 'Caduca mañana' when -1 then 'Caducó ayer'
             else case when c.pasado then 'Caducó hace ' || (hoy - c.caducidad) else 'Caduca en ' || (c.caducidad - hoy) end || ' días' end
             || case when c.lote <> '' then ' · lote ' || c.lote else '' end
             || case when c.quedan is not null then ' · quedaban ' || medida(c.quedan, c.quedan_en) else '' end
             || case when c.accion = 'rebajar' then coalesce(' al −' || c.descuento || ' %', ' rebajadas') else '' end,
           c.caducidad
    from candidatos c
    where c.puesto <= c.caducidad_tareas - (select count(*) from tareas t where t.tienda_id = c.tienda_id and t.dia = hoy and t.pedida)
    on conflict do nothing
    returning *
  ), registro as (
    insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo)
    select cadena_id, tienda_id, 'tarea_creada', id, motivo from nuevas
  )
  select count(*) into n from nuevas;
  return n;
end $$;

/** For phones with the previous version, and for the answers they still have to send. */
create or replace function responder_tarea(tarea uuid, cuantas numeric, que text) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); t tareas;
begin
  select * into t from tareas where id = tarea for update;
  if t.id is null or not veo_tienda(t.tienda_id) then raise exception 'tarea no encontrada' using errcode = '42501'; end if;
  if t.estado <> 'pendiente' then return; end if;
  update tareas set estado = case when cuantas is null then 'saltada' else 'hecha' end,
    quedan = cuantas, accion = que, hecha_por = u.id, hecha_at = now(), cambiada_at = now() where id = tarea;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (t.cadena_id, t.tienda_id, u.id, 'tarea_respondida', t.id, jsonb_build_object('quedan', cuantas, 'accion', que));
end $$;

/** What somebody says about a lot, asked or not: how many are left and what is done with them.
 *  `p`: id, tarea_id or linea_id or lote_id, cuantas (null skips the question), en, que, descuento, at. */
create function responder_lote(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  u perfiles := yo(); t tareas; v record;
  n numeric := (p->>'cuantas')::numeric;
  que text := case when n > 0 then coalesce(p->>'que', 'nada') else 'nada' end;
  -- A phone with the clock ahead must not leave answers in the future.
  cuando timestamptz := least(coalesce((p->>'at')::timestamptz, now()), now());
  el_dia date := (cuando at time zone 'Europe/Madrid')::date;
begin
  if exists (select 1 from tareas where respuesta_id = (p->>'id')::uuid) then return; end if;
  select * into t from tareas where id = (p->>'tarea_id')::uuid for update;
  if t.id is not null and t.estado <> 'pendiente' then return; end if;

  select * into v from (
    select l.id as linea_id, null::uuid as lote_id, l.cadena_id, e.tienda_id, l.producto_id, l.nombre, l.lote, l.caducidad, l.uds_caja
    from lineas l join entregas e on e.id = l.entrega_id
    where l.id = coalesce(t.linea_id, (p->>'linea_id')::uuid) and l.caducidad is not null and e.estado = 'cerrada'
    union all
    select null, x.id, x.cadena_id, x.tienda_id, x.producto_id, x.nombre, x.lote, x.caducidad, x.uds_caja
    from lotes x where x.id = coalesce(t.lote_id, (p->>'lote_id')::uuid)
  ) z limit 1;
  if v.tienda_id is null or not veo_tienda(v.tienda_id) then raise exception 'lote no encontrado' using errcode = '42501'; end if;
  if que = 'rebajar' and el_dia > v.caducidad then raise exception 'ya ha caducado: no se puede rebajar' using errcode = '22023'; end if;

  if t.id is null then
    select * into t from tareas where coalesce(lote_id, linea_id) = coalesce(v.lote_id, v.linea_id) and estado = 'pendiente' and dia = el_dia for update;
  end if;
  if t.id is null then
    -- Skipping what nobody asked says nothing.
    if n is null then return; end if;
    insert into tareas (cadena_id, tienda_id, linea_id, lote_id, producto_id, dia, producto, motivo, caducidad, pedida)
    values (v.cadena_id, v.tienda_id, v.linea_id, v.lote_id, v.producto_id, el_dia, v.nombre,
            'Anotado en la tienda' || case when v.lote <> '' then ' · lote ' || v.lote else '' end, v.caducidad, false)
    returning * into t;
  end if;
  update tareas set estado = case when n is null then 'saltada' else 'hecha' end, quedan = n, en = coalesce(p->>'en', 'cajas'),
    uds_caja = coalesce(uds_caja, v.uds_caja), accion = que,
    descuento = case when que = 'rebajar' then (p->>'descuento')::integer end,
    respuesta_id = (p->>'id')::uuid, hecha_por = u.id, hecha_at = cuando, cambiada_at = now()
  where id = t.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (t.cadena_id, t.tienda_id, u.id, 'tarea_respondida', t.id, p);
end $$;

/** A date somebody read on the shelf, of something that was already in the store. */
create function guardar_lote(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); prod uuid;
begin
  if u.tienda_id is null then raise exception 'solo una tienda apunta fechas' using errcode = '42501'; end if;
  prod := resolver_producto(u.cadena_id, (p->>'producto_id')::uuid, p->>'ean', p->>'nombre');
  if prod is null then raise exception 'falta el producto' using errcode = '22023'; end if;
  insert into lotes (id, cadena_id, tienda_id, producto_id, nombre, lote, caducidad, uds_caja, cuantas, en, creado_por, ocurrido_at)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, prod, (select nombre from productos where id = prod), coalesce(p->>'lote', ''),
          (p->>'caducidad')::date, nullif((p->>'uds_caja')::numeric, 0), (p->>'cuantas')::numeric, coalesce(p->>'en', 'cajas'),
          u.id, (p->>'ocurrido_at')::timestamptz)
  on conflict (id) do nothing;
  if not found then return; end if;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'lote', (p->>'id')::uuid, p);
end $$;

create or replace function guardar_recuento(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); prod uuid;
begin
  if u.tienda_id is null then raise exception 'solo una tienda recuenta' using errcode = '42501'; end if;
  prod := resolver_producto(u.cadena_id, (p->>'producto_id')::uuid, p->>'ean', p->>'nombre');
  insert into recuentos (id, cadena_id, tienda_id, producto_id, cajas, en, creado_por, ocurrido_at)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, prod, (p->>'cajas')::numeric, coalesce(p->>'en', 'cajas'), u.id, (p->>'ocurrido_at')::timestamptz)
  on conflict (id) do nothing;
  if not found then return; end if;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'recuento', prod, p);
end $$;

-- ---------------------------------------------------------------------------
-- The note: every date of a line, its taxes and its total
-- ---------------------------------------------------------------------------

alter table entregas
  -- As printed: [{"tipo": 10, "base": 100, "cuota": 10}].
  add column impuestos jsonb not null default '[]',
  add column total numeric(12, 2) check (total >= 0);

create or replace function guardar_entrega(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  u perfiles := yo();
  previa entregas; e entregas; prov uuid;
  nueva_rev integer := (p->>'rev')::integer;
begin
  if u.tienda_id is null then raise exception 'solo una tienda recibe' using errcode = '42501'; end if;

  select * into previa from entregas where id = (p->>'id')::uuid for update;
  if previa.id is not null then
    if previa.tienda_id <> u.tienda_id then raise exception 'entrega de otra tienda' using errcode = '42501'; end if;
    if previa.estado in ('cerrada', 'descartada') or previa.rev >= nueva_rev then return previa.estado; end if;
  end if;

  if trim(coalesce(p->>'proveedor', '')) <> '' then
    insert into proveedores (cadena_id, nombre) values (u.cadena_id, trim(p->>'proveedor'))
    on conflict (cadena_id, lower(nombre)) do nothing;
    select id into prov from proveedores where cadena_id = u.cadena_id and lower(nombre) = lower(trim(p->>'proveedor'));
  end if;

  insert into entregas (id, cadena_id, tienda_id, proveedor_id, proveedor, numero, fecha, estado, rev, iniciada_at, cerrada_at, creada_por, palets, marcada,
                        impuestos, total)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, prov, trim(coalesce(p->>'proveedor', '')), coalesce(p->>'numero', ''),
          coalesce(p->>'fecha', ''), p->>'estado', nueva_rev, (p->>'iniciada_at')::timestamptz,
          case when p->>'estado' = 'cerrada' then coalesce((p->>'cerrada_at')::timestamptz, now()) end, u.id,
          (p->>'palets')::integer, coalesce((p->>'marcada')::boolean, false), coalesce(nullif(p->'impuestos', 'null'), '[]'), (p->>'total')::numeric)
  on conflict (id) do update set
    proveedor_id = excluded.proveedor_id, proveedor = excluded.proveedor, numero = excluded.numero, fecha = excluded.fecha,
    estado = excluded.estado, rev = excluded.rev, cerrada_at = excluded.cerrada_at,
    palets = excluded.palets, marcada = excluded.marcada, impuestos = excluded.impuestos, total = excluded.total, cambiada_at = now()
  returning * into e;

  delete from lineas where entrega_id = e.id;
  insert into lineas (id, entrega_id, cadena_id, orden, nombre, ean, lote, caducidad, unidad, esperado, kilos, precio, importe,
                      confianza, contado, danado, modo, corregida, uds_caja, fresco, peticion)
  select (l->>'id')::uuid, e.id, u.cadena_id, n, l->>'nombre', coalesce(l->>'ean', ''), coalesce(l->>'lote', ''),
         (l->>'caducidad')::date, coalesce(l->>'unidad', ''), (l->>'esperado')::numeric, (l->>'kilos')::numeric,
         (l->>'precio')::numeric, (l->>'importe')::numeric, (l->>'confianza')::numeric, (l->>'contado')::numeric,
         coalesce((l->>'danado')::numeric, 0), l->>'modo', coalesce((l->>'corregida')::boolean, false),
         nullif((l->>'uds_caja')::numeric, 0), coalesce((l->>'fresco')::boolean, false), nullif(l->'peticion', 'null')
  from jsonb_array_elements(coalesce(p->'lineas', '[]')) with ordinality as t (l, n);
  insert into lotes (id, cadena_id, tienda_id, linea_id, nombre, lote, caducidad, uds_caja, cuantas, creado_por, ocurrido_at)
  select (x->>'id')::uuid, u.cadena_id, u.tienda_id, (l->>'id')::uuid, l->>'nombre', coalesce(x->>'lote', ''), (x->>'caducidad')::date,
         nullif((l->>'uds_caja')::numeric, 0), (x->>'cajas')::numeric, u.id, e.iniciada_at
  from jsonb_array_elements(coalesce(p->'lineas', '[]')) l, jsonb_array_elements(coalesce(nullif(l->'lotes', 'null'), '[]')) x
  where x->>'caducidad' is not null and (x->>'cajas')::numeric > 0;

  perform guardar_fotos(p->'fotos', u.cadena_id, u.tienda_id, entrega => e.id);

  -- The full document goes into the history, so every count can be traced afterwards.
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'entrega_' || e.estado, e.id, p);

  if e.estado = 'cerrada' then
    update lineas set producto_id = resolver_producto(u.cadena_id, null, ean, nombre, unidad) where entrega_id = e.id;
    update lotes x set producto_id = l.producto_id from lineas l where l.id = x.linea_id and l.entrega_id = e.id;
    perform poner_caso(e);
    perform revisar_precios(e);
  end if;
  return e.estado;
end $$;

-- ---------------------------------------------------------------------------
-- What one shift tells the next
-- ---------------------------------------------------------------------------

create table relevos (
  id uuid primary key, -- set by the phone
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  texto text not null check (length(texto) between 1 and 600),
  creado_por uuid not null references perfiles,
  ocurrido_at timestamptz not null,
  -- The first person of the next shift who says so.
  visto_por uuid references perfiles,
  visto_at timestamptz,
  cambiada_at timestamptz not null default now(),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);
create index relevos_cambiada on relevos (cadena_id, cambiada_at);
alter table relevos enable row level security;
create policy leer on relevos for select to authenticated using (veo_tienda(tienda_id));
revoke all on relevos from anon, authenticated;
grant select on relevos to authenticated;
grant all on relevos to service_role;

create function guardar_relevo(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo();
begin
  if u.tienda_id is null then raise exception 'solo una tienda deja relevos' using errcode = '42501'; end if;
  insert into relevos (id, cadena_id, tienda_id, texto, creado_por, ocurrido_at)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, trim(p->>'texto'), u.id, (p->>'ocurrido_at')::timestamptz)
  on conflict (id) do nothing;
end $$;

create function ver_relevo(relevo uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo();
begin
  if not exists (select 1 from relevos where id = relevo and tienda_id = u.tienda_id) then
    raise exception 'relevo no encontrado' using errcode = '42501';
  end if;
  update relevos set visto_por = u.id, visto_at = now(), cambiada_at = now() where id = relevo and visto_por is null;
end $$;

-- ---------------------------------------------------------------------------
-- What it comes to in euros, by store and never by person
-- ---------------------------------------------------------------------------

/** Cost of a box: of that line, or of the last time the product came with a price. */
create function coste_de(linea uuid, producto uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coste_caja(esperado, precio, importe) from lineas where id = linea),
    (select coste_caja(l.esperado, l.precio, l.importe) from lineas l join entregas e on e.id = l.entrega_id
     where l.producto_id = producto and e.estado = 'cerrada' and coste_caja(l.esperado, l.precio, l.importe) is not null
     order by e.cerrada_at desc limit 1))
$$;

/** This week, the last whole one and this month. `salvado` is what left the shelf after being marked
 *  down, at cost: sales are not known. `por_cobrar` is as of now in every period. */
create function panel() returns table (periodo text, tienda_id uuid, entregas integer, incidencias integer, por_cobrar numeric, cobrado numeric,
                                       tirado numeric, donado numeric, salvado numeric, roto numeric, sin_precio integer)
language sql stable security definer set search_path = public as $$
  with hoy as (select (now() at time zone 'Europe/Madrid')::date as d),
  periodos as (
    select x.periodo, x.desde::timestamp at time zone 'Europe/Madrid' as desde, x.hasta::timestamp at time zone 'Europe/Madrid' as hasta
    from hoy, lateral (values
      ('semana', date_trunc('week', d)::date, date_trunc('week', d)::date + 7),
      ('anterior', date_trunc('week', d)::date - 7, date_trunc('week', d)::date),
      ('mes', date_trunc('month', d)::date, (date_trunc('month', d) + interval '1 month')::date)) x (periodo, desde, hasta)
  ), ts as (select id from tiendas where soy_oficina() and cadena_id = mi_cadena()),
  dichas as (
    select k.tienda_id, k.hecha_at, k.accion, coalesce(k.lote_id, k.linea_id) as cual,
           case when k.en = 'cajas' then k.quedan else k.quedan / k.uds_caja end as cajas,
           coste_de(coalesce(k.linea_id, x.linea_id), k.producto_id) as coste
    from tareas k left join lotes x on x.id = k.lote_id
    where k.tienda_id in (select id from ts) and k.quedan is not null
  ), seguidas as (
    select d.*, lag(d.accion) over w as antes, lag(d.cajas) over w as antes_cajas from dichas d window w as (partition by d.cual order by d.hecha_at)
  ), sumas as (
    select s.tienda_id, s.hecha_at as at, 'tirado' as que, s.cajas * s.coste as euros, true as cuenta from seguidas s where s.accion = 'tirar'
    union all select s.tienda_id, s.hecha_at, 'donado', s.cajas * s.coste, true from seguidas s where s.accion = 'donar'
    union all select s.tienda_id, s.hecha_at, 'salvado', greatest(s.antes_cajas - s.cajas, 0) * s.coste, s.antes_cajas is distinct from s.cajas
      from seguidas s where s.antes = 'rebajar'
    union all select r.tienda_id, r.ocurrida_at, 'roto', r.cajas * coste_de(r.linea_id, r.producto_id), true
      from roturas r where r.tienda_id in (select id from ts) and r.estado <> 'rechazada' and r.origen = 'balda'
    union all select c.tienda_id, h.creado_at, 'cobrado', c.importe, true
      from casos c join hechos h on h.entidad_id = c.id and h.tipo = 'caso_cobrada' where c.tienda_id in (select id from ts)
  )
  select p.periodo, t.id,
    (select count(*) from entregas e where e.tienda_id = t.id and e.estado = 'cerrada' and e.cerrada_at >= p.desde and e.cerrada_at < p.hasta)::integer,
    (select count(*) from casos c join entregas e on e.id = c.entrega_id where c.tienda_id = t.id and e.cerrada_at >= p.desde and e.cerrada_at < p.hasta)::integer,
    coalesce((select sum(c.importe) from casos c where c.tienda_id = t.id and c.estado in ('por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada')), 0),
    round(coalesce(sum(s.euros) filter (where s.que = 'cobrado'), 0), 2), round(coalesce(sum(s.euros) filter (where s.que = 'tirado'), 0), 2),
    round(coalesce(sum(s.euros) filter (where s.que = 'donado'), 0), 2), round(coalesce(sum(s.euros) filter (where s.que = 'salvado'), 0), 2),
    round(coalesce(sum(s.euros) filter (where s.que = 'roto'), 0), 2), (count(*) filter (where s.cuenta and s.euros is null))::integer
  from periodos p cross join ts t
  left join sumas s on s.tienda_id = t.id and s.at >= p.desde and s.at < p.hasta
  group by p.periodo, p.desde, p.hasta, t.id
$$;

-- ---------------------------------------------------------------------------
-- What Alba looks up, now with units and with every date
-- ---------------------------------------------------------------------------

drop function buscar_productos(text, uuid, integer);
create function buscar_productos(texto text default '', en_tienda uuid default null, tope integer default 15)
returns table (id uuid, nombre text, formato text, ean text, visto numeric, visto_en text, visto_at timestamptz, recontado boolean, tienda_id uuid,
               caducidad date, lote text, total bigint)
language sql stable security invoker set search_path = public as $$
  with palabras as (
    -- "leches" has to find "leche", and "panes", "pan".
    select distinct regexp_replace(w, '(?<=...)e?s$', '') as w
    from regexp_split_to_table(sin_acentos(coalesce(texto, '')), '[^a-z0-9ñç]+') w
    where length(w) > 2 and w not in ('del', 'las', 'los', 'con', 'sin', 'una', 'que', 'para')
  ), encontrados as (
    select p.id, p.nombre, p.formato,
           (select count(*) from palabras where position(w in sin_acentos(p.nombre)) > 0
              or exists (select 1 from producto_eans x where x.producto_id = p.id and x.ean = w)) as aciertos
    from productos p
  ), elegidos as (
    select * from encontrados
    where aciertos > 0 or trim(coalesce(texto, '')) = ''
  ), vistas as (
    select l.producto_id, greatest(coalesce(l.revisado, l.contado) - coalesce(l.danado_revisado, l.danado), 0) as cuantas, 'cajas' as en,
           e.cerrada_at as at, false as recontado, e.tienda_id
    from lineas l join entregas e on e.id = l.entrega_id
    where e.estado = 'cerrada' and l.contado is not null
    union all select r.producto_id, r.cajas, r.en, r.ocurrido_at, true, r.tienda_id from recuentos r
    union all select t.producto_id, t.quedan, t.en, t.hecha_at, true, t.tienda_id from tareas t where t.quedan is not null
  ), ultima as (
    select distinct on (v.producto_id) v.* from vistas v join elegidos g on g.id = v.producto_id
    where en_tienda is null or v.tienda_id = en_tienda
    order by v.producto_id, v.at desc
  )
  select g.id, g.nombre, g.formato, (select min(x.ean) from producto_eans x where x.producto_id = g.id),
         u.cuantas, u.en, u.at, u.recontado, u.tienda_id, c.caducidad, c.lote, count(*) over ()
  from elegidos g
  left join ultima u on u.producto_id = g.id
  left join lateral (
    select v.caducidad, v.lote from lotes_vivos v
    where v.producto_id = g.id and v.caducidad >= (now() at time zone 'Europe/Madrid')::date
      and (en_tienda is null or v.tienda_id = en_tienda)
    order by v.caducidad limit 1
  ) c on true
  order by g.aciertos desc, u.at desc nulls last, g.nombre
  limit least(greatest(tope, 1), 50)
$$;

revoke execute on function equipo(), alta_persona(uuid, uuid, text, uuid, text, text), cambiar_rol(uuid, text), medida(numeric, text),
  responder_lote(jsonb), guardar_lote(jsonb), guardar_relevo(jsonb), ver_relevo(uuid), coste_de(uuid, uuid), panel(),
  buscar_productos(text, uuid, integer) from public, anon, authenticated;
grant execute on function equipo(), cambiar_rol(uuid, text), responder_lote(jsonb), guardar_lote(jsonb), guardar_relevo(jsonb), ver_relevo(uuid),
  panel(), buscar_productos(text, uuid, integer) to authenticated;
grant execute on function alta_persona(uuid, uuid, text, uuid, text, text) to service_role;
