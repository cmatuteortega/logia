-- The checks a chain copies from its own food safety plan (temperatures, cleaning, pests…), what the
-- stores write down about them, and what has to be handed over in an inspection, to the accountant or
-- to answer for what is thrown away. Nobody can edit or delete a record: a mistake is corrected with
-- another one next to it, and what was not written down shows up as such.

-- ---------------------------------------------------------------------------
-- What to check
-- ---------------------------------------------------------------------------

create table controles (
  id uuid primary key, -- set by the phone
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  -- A check is never edited: a version takes the place of the previous one, so every record stays next
  -- to the limits of its day. `serie` is the id of the first version.
  serie uuid not null,
  tipo text not null check (tipo in ('temperatura', 'hecho')),
  nombre text not null check (length(nombre) between 1 and 80),
  -- What to do if it goes wrong, in the words of the plan.
  instrucciones text not null default '' check (length(instrucciones) <= 600),
  minimo numeric(5, 1),
  maximo numeric(5, 1),
  -- `entrega`: when something arrives, so nobody can tell that one is missing.
  cada text not null check (cada in ('dia', 'semana', 'mes', 'entrega')),
  veces smallint not null default 1 check (veces between 1 and 6),
  -- 1 is Monday. Only for the daily ones.
  dias smallint[] not null default '{1,2,3,4,5,6,7}' check (cardinality(dias) between 1 and 7 and dias <@ '{1,2,3,4,5,6,7}'::smallint[]),
  desde date not null,
  -- The first day it no longer counts.
  hasta date,
  creado_por uuid not null references perfiles,
  cambiada_at timestamptz not null default now(),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id),
  check (case when tipo = 'temperatura' then num_nonnulls(minimo, maximo) > 0 else num_nonnulls(minimo, maximo) = 0 end),
  check (minimo <= maximo),
  check (cada = 'dia' or veces = 1)
);
create index controles_cambiada on controles (cadena_id, cambiada_at);
create unique index controles_vigente on controles (serie) where hasta is null;

-- ---------------------------------------------------------------------------
-- What was seen
-- ---------------------------------------------------------------------------

create table registros (
  id uuid primary key, -- set by the phone
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  control_id uuid not null references controles,
  entrega_id uuid references entregas,
  valor numeric(5, 1),
  -- Decided here with the limits of its check, whatever the phone says.
  bien boolean not null,
  accion text check (accion in ('ajustar', 'mover', 'tirar', 'avisar', 'otra')),
  nota text not null default '' check (length(nota) <= 600),
  -- The record this one puts right. That one stays.
  corrige uuid references registros,
  creado_por uuid not null references perfiles,
  ocurrido_at timestamptz not null,
  -- When it got here: without coverage it can be much later.
  recibido_at timestamptz not null default now(),
  revisado_por uuid references perfiles,
  revisado_at timestamptz,
  revision text not null default '' check (length(revision) <= 600),
  cambiada_at timestamptz not null default now(),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);
create index registros_cambiada on registros (cadena_id, cambiada_at);
create index registros_tienda on registros (tienda_id, ocurrido_at);
create index registros_corrige on registros (corrige) where corrige is not null;

/** Days a store did not open: what was not written down then is not missing. */
create table cierres (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  dia date not null,
  cerrada boolean not null,
  creado_por uuid not null references perfiles,
  cambiada_at timestamptz not null default now(),
  unique (tienda_id, dia),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);
create index cierres_cambiada on cierres (cadena_id, cambiada_at);

alter table controles enable row level security;
alter table registros enable row level security;
alter table cierres enable row level security;
create policy leer on controles for select to authenticated using (veo_tienda(tienda_id));
create policy leer on registros for select to authenticated using (veo_tienda(tienda_id));
create policy leer on cierres for select to authenticated using (veo_tienda(tienda_id));
revoke all on controles, registros, cierres from anon, authenticated;
grant select on controles, registros, cierres to authenticated;
grant all on controles, registros, cierres to service_role;

alter table fotos
  add column registro_id uuid references registros,
  drop constraint fotos_tipo_check,
  add constraint fotos_tipo_check check (tipo in ('albaran', 'incidencia', 'etiqueta', 'rotura', 'ficha', 'respuesta', 'control'));
create index fotos_registro on fotos (registro_id);

drop policy leer on fotos;
create policy leer on fotos for select to authenticated using (
  exists (select 1 from entregas e where e.id = entrega_id and veo_tienda(e.tienda_id))
  or exists (select 1 from roturas r where r.id = rotura_id and veo_tienda(r.tienda_id))
  or exists (select 1 from registros r where r.id = registro_id and veo_tienda(r.tienda_id))
  or (caso_id is not null and cadena_id = (select mi_cadena()) and (select soy_oficina()))
  or (producto_id is not null and cadena_id = (select mi_cadena())));

drop function guardar_fotos(jsonb, uuid, uuid, uuid, uuid, uuid);
create function guardar_fotos(p jsonb, cadena uuid, tienda uuid, entrega uuid default null, rotura uuid default null, producto uuid default null, registro uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p, '[]')) f
             where f->>'ruta' not like cadena || '/' || tienda || '/%') then
    raise exception 'foto fuera de la tienda' using errcode = '42501';
  end if;
  insert into fotos (id, cadena_id, entrega_id, rotura_id, producto_id, registro_id, linea_id, tipo, ruta)
  select (f->>'id')::uuid, cadena, entrega, rotura, producto, registro, (f->>'linea_id')::uuid, f->>'tipo', f->>'ruta'
  from jsonb_array_elements(coalesce(p, '[]')) f
  on conflict (id) do nothing;
end $$;

/** The office sets what its stores check. `p`: a list of id, sustituye (the version it takes the place
 *  of), tienda_id, tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias. */
create function guardar_controles(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); c jsonb; antes controles; hoy date := (now() at time zone 'Europe/Madrid')::date; en uuid;
begin
  if u.rol <> 'oficina' then raise exception 'solo la oficina' using errcode = '42501'; end if;
  for c in select * from jsonb_array_elements(p) loop
    continue when exists (select 1 from controles where id = (c->>'id')::uuid);
    antes := null;
    if c->>'sustituye' is not null then
      select * into antes from controles where id = (c->>'sustituye')::uuid and cadena_id = u.cadena_id for update;
      if antes.id is null then raise exception 'control no encontrado' using errcode = '42501'; end if;
      if antes.hasta is not null then raise exception 'otra persona ya ha cambiado este control' using errcode = '22023'; end if;
      update controles set hasta = hoy, cambiada_at = now() where id = antes.id;
    end if;
    en := coalesce(antes.tienda_id, (c->>'tienda_id')::uuid);
    if not exists (select 1 from tiendas where id = en and cadena_id = u.cadena_id) then
      raise exception 'tienda no encontrada' using errcode = '42501';
    end if;
    insert into controles (id, cadena_id, tienda_id, serie, tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias, desde, creado_por)
    values ((c->>'id')::uuid, u.cadena_id, en, coalesce(antes.serie, (c->>'id')::uuid), coalesce(antes.tipo, c->>'tipo'), trim(c->>'nombre'),
            trim(coalesce(c->>'instrucciones', '')), (c->>'minimo')::numeric, (c->>'maximo')::numeric, c->>'cada',
            case when c->>'cada' = 'dia' then coalesce((c->>'veces')::smallint, 1) else 1 end,
            coalesce((select array_agg(distinct d::smallint order by d::smallint) from jsonb_array_elements_text(c->'dias') d), '{1,2,3,4,5,6,7}'), hoy, u.id);
    if (select count(*) from controles where tienda_id = en and hasta is null) > 80 then
      raise exception 'demasiados controles en una tienda' using errcode = '22023';
    end if;
    insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos) values (u.cadena_id, en, u.id, 'control', (c->>'id')::uuid, c);
  end loop;
end $$;

/** It is no longer asked for. What was written down stays. */
create function quitar_control(control uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); c controles;
begin
  select * into c from controles where id = control and cadena_id = u.cadena_id for update;
  if u.rol <> 'oficina' or c.id is null then raise exception 'control no encontrado' using errcode = '42501'; end if;
  if c.hasta is not null then return; end if;
  update controles set hasta = (now() at time zone 'Europe/Madrid')::date, cambiada_at = now() where id = control;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id) values (c.cadena_id, c.tienda_id, u.id, 'control_quitado', c.id);
end $$;

/** What somebody has just seen, or what puts right an earlier record.
 *  `p`: id, control_id, entrega_id, valor or bien, accion, nota, corrige, at, fotos. */
create function guardar_registro(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  u perfiles := yo(); c controles; o registros; v numeric := round((p->>'valor')::numeric, 1); ok boolean;
  nota_limpia text := trim(coalesce(p->>'nota', ''));
begin
  if exists (select 1 from registros where id = (p->>'id')::uuid) then return; end if;
  select * into c from controles where id = (p->>'control_id')::uuid;
  if c.id is null or not veo_tienda(c.tienda_id) then raise exception 'control no encontrado' using errcode = '42501'; end if;
  if p->>'corrige' is not null then
    select * into o from registros where id = (p->>'corrige')::uuid and control_id = c.id;
    if o.id is null or not (o.creado_por = u.id or u.rol in ('encargado', 'oficina')) then
      raise exception 'registro no encontrado' using errcode = '42501';
    end if;
    if nota_limpia = '' then raise exception 'falta decir por qué se corrige' using errcode = '22023'; end if;
  elsif u.tienda_id is distinct from c.tienda_id then
    raise exception 'solo lo anota quien está en la tienda' using errcode = '42501';
  end if;
  if c.tipo = 'temperatura' then
    if v is null or v not between -80 and 150 then raise exception 'falta la temperatura' using errcode = '22023'; end if;
    ok := v between coalesce(c.minimo, v) and coalesce(c.maximo, v);
  else
    v := null;
    ok := (p->>'bien')::boolean;
    if ok is null then raise exception 'falta decir si está hecho' using errcode = '22023'; end if;
  end if;
  insert into registros (id, cadena_id, tienda_id, control_id, entrega_id, valor, bien, accion, nota, corrige, creado_por, ocurrido_at)
  values ((p->>'id')::uuid, c.cadena_id, c.tienda_id, c.id,
          coalesce(o.entrega_id, (select e.id from entregas e where e.id = (p->>'entrega_id')::uuid and e.tienda_id = c.tienda_id)),
          v, ok, case when not ok then p->>'accion' end, nota_limpia, o.id, u.id,
          -- A correction talks about the same moment. A phone with the clock ahead must not write in the future.
          coalesce(o.ocurrido_at, least(coalesce((p->>'at')::timestamptz, now()), now())))
  on conflict (id) do nothing;
  if not found then return; end if;
  perform guardar_fotos(p->'fotos', c.cadena_id, c.tienda_id, registro => (p->>'id')::uuid);
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (c.cadena_id, c.tienda_id, u.id, case when o.id is null then 'registro' else 'registro_corregido' end, (p->>'id')::uuid, p);
end $$;

/** Something went wrong and somebody in charge has looked at what was done. Same people as for a breakage. */
create function revisar_registro(registro uuid, nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); r registros;
begin
  select * into r from registros where id = registro for update;
  if r.id is null or r.cadena_id <> u.cadena_id
     or not (u.rol = 'oficina' or (u.rol = 'encargado' and r.tienda_id = u.tienda_id and r.creado_por <> u.id)) then
    raise exception 'registro no encontrado' using errcode = '42501';
  end if;
  if r.revisado_at is not null then return; end if;
  update registros set revisado_por = u.id, revisado_at = now(), revision = left(trim(coalesce(revisar_registro.nota, '')), 600), cambiada_at = now() where id = registro;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (r.cadena_id, r.tienda_id, u.id, 'registro_revisado', r.id, jsonb_build_object('nota', revisar_registro.nota));
end $$;

/** Whoever runs the store, or the office, says that it did not open that day, or that it did after all. */
create function marcar_cierre(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); t uuid := (p->>'tienda_id')::uuid; d date := (p->>'dia')::date; si boolean := coalesce((p->>'cerrada')::boolean, true); n integer;
begin
  if not veo_tienda(t) or u.rol = 'tienda' then raise exception 'solo el encargado o la oficina' using errcode = '42501'; end if;
  if d > (now() at time zone 'Europe/Madrid')::date then raise exception 'ese día no ha llegado' using errcode = '22023'; end if;
  insert into cierres as x (cadena_id, tienda_id, dia, cerrada, creado_por) values (u.cadena_id, t, d, si, u.id)
  on conflict (tienda_id, dia) do update set cerrada = si, creado_por = u.id, cambiada_at = now() where x.cerrada <> si;
  get diagnostics n = row_count;
  if n > 0 then
    insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos) values (u.cadena_id, t, u.id, 'cierre', t, p);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- What the papers ask for and was not written down
-- ---------------------------------------------------------------------------

alter table proveedores
  add column nif text not null default '' check (length(nif) <= 20),
  add column direccion text not null default '' check (length(direccion) <= 200);

/** `p`: id, and what changes of correo, nif and direccion. `correo_proveedor` stays for the phones with the previous version. */
create function guardar_proveedor(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo();
begin
  if u.rol <> 'oficina' then raise exception 'solo la oficina' using errcode = '42501'; end if;
  update proveedores set email = case when p ? 'correo' then nullif(trim(p->>'correo'), '') else email end,
    nif = upper(trim(coalesce(p->>'nif', nif))), direccion = trim(coalesce(p->>'direccion', direccion))
  where id = (p->>'id')::uuid and cadena_id = u.cadena_id;
end $$;

-- Who something was given to.
alter table tareas add column entidad text not null default '' check (length(entidad) <= 80);

/** As before, and now `entidad` when it is given away. */
create or replace function responder_lote(p jsonb) returns void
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
    entidad = case when que = 'donar' then left(trim(coalesce(p->>'entidad', '')), 80) else '' end,
    respuesta_id = (p->>'id')::uuid, hecha_por = u.id, hecha_at = cuando, cambiada_at = now()
  where id = t.id;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (t.cadena_id, t.tienda_id, u.id, 'tarea_respondida', t.id, p);
end $$;

-- ---------------------------------------------------------------------------
-- What gets downloaded
-- ---------------------------------------------------------------------------

/** What left the shelves without being sold as it came, one row each and with its product. `cuantas` is
 *  as somebody said it; `kilos`, only when the note brought the weight. Nothing for whoever is not the office. */
create function movimientos_detalle() returns table (tienda_id uuid, at timestamptz, que text, euros numeric, cuenta boolean,
  nombre text, lote text, caducidad date, cuantas numeric, en text, kilos numeric, descuento integer, detalle text)
language sql stable security definer set search_path = public as $$
  with ts as (select id from tiendas where soy_oficina() and cadena_id = mi_cadena()),
  dichas as (
    select k.tienda_id, k.hecha_at, k.accion, k.producto, k.caducidad, k.quedan, k.en, k.descuento, k.entidad, coalesce(k.lote_id, k.linea_id) as cual,
           coalesce(x.lote, l.lote, '') as lote, l.kilos / nullif(l.esperado, 0) as kilos_caja,
           case when k.en = 'cajas' then k.quedan else k.quedan / k.uds_caja end as cajas,
           coste_de(coalesce(k.linea_id, x.linea_id), k.producto_id) as coste
    from tareas k left join lotes x on x.id = k.lote_id left join lineas l on l.id = coalesce(k.linea_id, x.linea_id)
    where k.tienda_id in (select id from ts) and k.quedan is not null
  ), seguidas as (
    select d.*, lag(d.accion) over w as antes, lag(d.cajas) over w as antes_cajas from dichas d window w as (partition by d.cual order by d.hecha_at)
  )
  select s.tienda_id, s.hecha_at, case s.accion when 'tirar' then 'tirado' when 'donar' then 'donado' else 'rebajado' end, s.cajas * s.coste, s.accion <> 'rebajar',
         s.producto, s.lote, s.caducidad, s.quedan, s.en, s.cajas * s.kilos_caja, s.descuento, s.entidad
    from seguidas s where s.accion in ('tirar', 'donar', 'rebajar')
  union all select s.tienda_id, s.hecha_at, 'salvado', greatest(s.antes_cajas - s.cajas, 0) * s.coste, s.antes_cajas is distinct from s.cajas,
         s.producto, s.lote, s.caducidad, greatest(s.antes_cajas - s.cajas, 0), 'cajas', greatest(s.antes_cajas - s.cajas, 0) * s.kilos_caja, null, ''
    from seguidas s where s.antes = 'rebajar'
  union all select r.tienda_id, r.ocurrida_at, 'roto', r.cajas * coste_de(r.linea_id, r.producto_id), true,
         r.nombre, coalesce(l.lote, ''), l.caducidad, r.cajas, 'cajas', r.cajas * l.kilos / nullif(l.esperado, 0), null, r.motivo
    from roturas r left join lineas l on l.id = r.linea_id where r.tienda_id in (select id from ts) and r.estado <> 'rechazada' and r.origen = 'balda'
$$;

/** Same figures as before, now from `movimientos_detalle`, so what is downloaded adds up to what is shown. */
create or replace function movimientos() returns table (tienda_id uuid, at timestamptz, que text, euros numeric, cuenta boolean)
language sql stable security definer set search_path = public as $$
  select d.tienda_id, d.at, d.que, d.euros, d.cuenta from movimientos_detalle() d where d.que <> 'rebajado'
  union all select c.tienda_id, h.creado_at, 'cobrado', c.importe, true
    from casos c join hechos h on h.entidad_id = c.id and h.tipo = 'caso_cobrada' where soy_oficina() and c.cadena_id = mi_cadena()
$$;

/** Days each download covers at most. Same as `DESCARGA_DIAS` in reglas.ts. */
create function descarga_dias(paquete text, buscando boolean default false) returns integer language sql immutable as
$$ select case when paquete = 'desperdicio' or (paquete = 'inspeccion' and buscando) then 400 when paquete in ('inspeccion', 'gestoria') then 100 end $$;

/** Everything one file needs; the phone only gives it shape. `inspeccion` is about one store, carries no
 *  amounts, and whoever runs that store can ask for it; the other two are for the office. With `texto`
 *  (supplier, number, product, barcode or lot) it is only about where that came from and where it went. */
create function descarga(paquete text, desde date, hasta date, en_tienda uuid default null, texto text default '') returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '30s' as $$
declare
  u perfiles := yo(); r jsonb;
  ini timestamptz := desde::timestamp at time zone 'Europe/Madrid'; fin timestamptz := (hasta + 1)::timestamp at time zone 'Europe/Madrid';
  q text := sin_acentos(trim(coalesce(texto, ''))); n text := sin_guiones(coalesce(texto, ''));
  -- A week or a month that ends in this period may have been written down before it.
  ini_registros timestamptz := least(date_trunc('week', desde::timestamp), date_trunc('month', desde::timestamp)) at time zone 'Europe/Madrid';
begin
  if not (u.rol = 'oficina' or (paquete = 'inspeccion' and u.rol = 'encargado' and en_tienda = u.tienda_id)) then
    raise exception 'esto lo descarga la oficina' using errcode = '42501';
  end if;
  if (en_tienda is not null and not veo_tienda(en_tienda)) or (paquete = 'inspeccion' and en_tienda is null) then
    raise exception 'tienda no encontrada' using errcode = '42501';
  end if;
  if descarga_dias(paquete, q <> '') is null or desde is null or hasta is null or hasta < desde or hasta - desde >= descarga_dias(paquete, q <> '') then
    raise exception 'periodo no válido' using errcode = '22023';
  end if;

  if paquete = 'inspeccion' then
    with ents as materialized (
      select e.id, e.numero, e.fecha, e.cerrada_at, coalesce(p.nombre, e.proveedor) as proveedor, coalesce(p.nif, '') as nif, coalesce(p.direccion, '') as direccion, f.nombre as por,
             q = '' or position(q in sin_acentos(coalesce(p.nombre, e.proveedor))) > 0 or (n <> '' and position(n in sin_guiones(e.numero)) > 0) as directa
      from entregas e left join proveedores p on p.id = e.proveedor_id left join perfiles f on f.id = e.creada_por
      where e.estado = 'cerrada' and e.tienda_id = en_tienda and e.cerrada_at >= ini and e.cerrada_at < fin
    ), lins as materialized (
      select e.id as entrega, e.cerrada_at as at, e.proveedor, e.nif, e.direccion, e.numero, e.fecha, e.por, e.directa, l.orden, l.nombre, l.ean, z.lote, z.caducidad, z.cuantas,
             l.uds_caja, l.unidad, l.contado is not null as comprobada
      from ents e join lineas l on l.entrega_id = e.id
      cross join lateral (
        select l.lote, l.caducidad, coalesce(l.revisado, l.contado, l.esperado) - coalesce((select sum(x.cuantas) from lotes x where x.linea_id = l.id), 0) as cuantas
        union all select x.lote, x.caducidad, x.cuantas from lotes x where x.linea_id = l.id
      ) z
    ), fuera as materialized (
      select t.hecha_at as at, t.producto as nombre, coalesce(x.lote, l.lote, '') as lote, t.caducidad, t.accion as que, t.quedan as cuantas, t.en, t.entidad as detalle
      from tareas t left join lotes x on x.id = t.lote_id left join lineas l on l.id = coalesce(t.linea_id, x.linea_id)
      where t.tienda_id = en_tienda and t.accion in ('rebajar', 'donar', 'tirar') and t.quedan > 0 and t.hecha_at >= ini and t.hecha_at < fin
      union all
      select o.ocurrida_at, o.nombre, coalesce(l.lote, ''), l.caducidad, 'rotura', o.cajas, 'cajas', o.motivo
      from roturas o left join lineas l on l.id = o.linea_id
      where o.tienda_id = en_tienda and o.estado <> 'rechazada' and o.ocurrida_at >= ini and o.ocurrida_at < fin
    ), regs as materialized (
      select g.*, e.numero, coalesce(p.nombre, e.proveedor) as proveedor, (select count(*) from fotos f where f.registro_id = g.id) as fotos
      from registros g left join entregas e on e.id = g.entrega_id left join proveedores p on p.id = e.proveedor_id
      where q = '' and g.tienda_id = en_tienda and g.ocurrido_at >= ini_registros and g.ocurrido_at < fin
    )
    select jsonb_build_object(
      'recibido', coalesce((select jsonb_agg(to_jsonb(x) - 'directa' - 'orden' order by x.at, x.entrega, x.orden) from lins x
        where x.directa or position(q in sin_acentos(x.nombre)) > 0 or x.ean = q or (n <> '' and position(n in sin_guiones(x.lote)) > 0)), '[]'),
      'salidas', coalesce((select jsonb_agg(to_jsonb(x) order by x.at) from fuera x
        where q = '' or position(q in sin_acentos(x.nombre)) > 0 or (n <> '' and position(n in sin_guiones(x.lote)) > 0)
          -- Asked for a supplier or a note: where what came with it went.
          or (x.lote <> '' and (x.nombre, x.lote) in (select l.nombre, l.lote from lins l where l.directa))), '[]'),
      'controles', coalesce((select jsonb_agg(to_jsonb(c) - 'cadena_id' - 'creado_por' - 'cambiada_at' order by c.tipo desc, c.nombre, c.desde) from controles c
        where q = '' and c.tienda_id = en_tienda and c.desde <= descarga.hasta and coalesce(c.hasta, 'infinity') >= ini_registros::date), '[]'),
      'registros', coalesce((select jsonb_agg(to_jsonb(g) - 'cadena_id' - 'cambiada_at' order by g.ocurrido_at, g.recibido_at) from regs g), '[]'),
      'cierres', coalesce((select jsonb_agg(jsonb_build_object('dia', x.dia, 'cerrada', x.cerrada, 'tienda_id', x.tienda_id, 'creado_por', x.creado_por) order by x.dia) from cierres x
        where q = '' and x.tienda_id = en_tienda and x.cerrada and x.dia between descarga.desde and descarga.hasta), '[]'),
      'personas', coalesce((select jsonb_object_agg(f.id, f.nombre) from perfiles f where f.cadena_id = u.cadena_id
        and (f.id in (select creado_por from regs union select revisado_por from regs) or f.id in (select x.creado_por from cierres x where x.tienda_id = en_tienda))), '{}'))
    into r;
  elsif paquete = 'gestoria' then
    select jsonb_build_object('entregas', coalesce(jsonb_agg(to_jsonb(x) order by x.recibida_at), '[]')) into r
    from (
      select e.id, t.nombre as tienda, coalesce(p.nombre, e.proveedor) as proveedor, coalesce(p.nif, '') as nif, e.numero, e.fecha, e.cerrada_at as recibida_at,
             s.sumado, s.completo, coalesce(e.impuestos, '[]') as impuestos, e.total,
             case when c.enviada_at is not null or c.estado = 'cobrada' then coalesce(c.reclamado, c.importe) end as reclamado,
             case when c.estado = 'cobrada' then c.importe end as abonado, case when c.estado = 'cobrada' then c.abono else '' end as abono,
             (select coalesce(jsonb_agg(f.ruta order by f.id), '[]') from fotos f where f.entrega_id = e.id and f.tipo = 'albaran') as fotos
      from entregas e join tiendas t on t.id = e.tienda_id left join proveedores p on p.id = e.proveedor_id
      left join casos c on c.entrega_id = e.id and c.estado <> 'descartada'
      cross join lateral (select coalesce(sum(l.importe), 0) as sumado, coalesce(bool_and(l.importe is not null), false) as completo from lineas l where l.entrega_id = e.id) s
      where e.estado = 'cerrada' and e.cadena_id = u.cadena_id and (en_tienda is null or e.tienda_id = en_tienda) and e.cerrada_at >= ini and e.cerrada_at < fin
    ) x;
  else
    select jsonb_build_object('movimientos', coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]')) into r
    from (
      select t.nombre as tienda, m.at, m.que, round(m.euros, 2) as euros, m.nombre, m.lote, m.caducidad, m.cuantas, m.en, round(m.kilos, 2) as kilos, m.descuento, m.detalle
      from movimientos_detalle() m join tiendas t on t.id = m.tienda_id
      where (m.cuenta or m.que = 'rebajado') and (en_tienda is null or m.tienda_id = en_tienda) and m.at >= ini and m.at < fin
    ) x;
  end if;

  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, en_tienda, u.id, 'descarga', u.cadena_id, jsonb_build_object('paquete', paquete, 'desde', desde, 'hasta', hasta, 'texto', texto));
  return r || jsonb_build_object('paquete', paquete, 'cadena', (select nombre from cadenas where id = u.cadena_id),
    'tienda', coalesce((select nombre from tiendas where id = en_tienda), 'Todas las tiendas'), 'por', u.nombre, 'hecha_at', now());
end $$;

revoke execute on function guardar_fotos(jsonb, uuid, uuid, uuid, uuid, uuid, uuid), guardar_controles(jsonb), quitar_control(uuid), guardar_registro(jsonb),
  revisar_registro(uuid, text), marcar_cierre(jsonb), guardar_proveedor(jsonb), movimientos_detalle(), descarga_dias(text, boolean),
  descarga(text, date, date, uuid, text) from public, anon, authenticated;
grant execute on function guardar_controles(jsonb), quitar_control(uuid), guardar_registro(jsonb), revisar_registro(uuid, text), marcar_cierre(jsonb),
  guardar_proveedor(jsonb), descarga(text, date, date, uuid, text) to authenticated;
grant execute on function guardar_fotos(jsonb, uuid, uuid, uuid, uuid, uuid, uuid), descarga_dias(text, boolean) to service_role;
