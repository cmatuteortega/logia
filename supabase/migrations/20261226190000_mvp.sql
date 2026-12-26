-- Logia MVP: deliveries, evidence, claims and daily tasks.
--
-- The tables are read-only for the app: every write goes through one of the functions
-- below, so the amounts, the permissions and the history cannot be bypassed from a phone.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Who
-- ---------------------------------------------------------------------------

create table cadenas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  creada_at timestamptz not null default now()
);

create table tiendas (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  nombre text not null,
  unique (id, cadena_id)
);

create table perfiles (
  id uuid primary key references auth.users on delete cascade,
  cadena_id uuid not null references cadenas,
  -- Empty for the office, which sees every store of the chain.
  tienda_id uuid,
  nombre text not null,
  rol text not null check (rol in ('tienda', 'oficina')),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id),
  check (rol = 'oficina' or tienda_id is not null)
);

create table proveedores (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  nombre text not null,
  email text
);
create unique index proveedores_nombre on proveedores (cadena_id, lower(nombre));

-- ---------------------------------------------------------------------------
-- What happened
-- ---------------------------------------------------------------------------

create table entregas (
  id uuid primary key, -- set by the phone, so a retry can never create a second one
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  proveedor_id uuid references proveedores,
  proveedor text not null default '',
  numero text not null default '',
  fecha text not null default '',
  estado text not null check (estado in ('por_leer', 'en_curso', 'cerrada')),
  rev integer not null,
  iniciada_at timestamptz not null,
  cerrada_at timestamptz,
  creada_por uuid not null references perfiles,
  recibida_at timestamptz not null default now(),
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);
create index entregas_tienda on entregas (tienda_id, iniciada_at desc);
create index entregas_proveedor on entregas (proveedor_id, cerrada_at desc);

create table lineas (
  id uuid primary key,
  entrega_id uuid not null references entregas on delete cascade,
  cadena_id uuid not null references cadenas,
  orden integer not null,
  nombre text not null,
  ean text not null default '',
  lote text not null default '',
  caducidad date,
  unidad text not null default '',
  esperado numeric(12, 3) not null check (esperado >= 0),
  kilos numeric(12, 3) check (kilos >= 0),
  precio numeric(12, 4) check (precio >= 0),
  -- Line total as printed on the note. Every amount claimed comes from it.
  importe numeric(12, 2) check (importe >= 0),
  confianza numeric(3, 2),
  -- Null means nobody checked the line.
  contado numeric(12, 3) check (contado >= 0),
  danado numeric(12, 3) not null default 0 check (danado >= 0),
  modo text check (modo in ('ciegas', 'bloque', 'manual')),
  -- A person changed what the AI had read.
  corregida boolean not null default false,
  check (contado is null or danado <= contado)
);
create index lineas_entrega on lineas (entrega_id, orden);

create table fotos (
  id uuid primary key,
  cadena_id uuid not null references cadenas,
  entrega_id uuid references entregas on delete cascade,
  linea_id uuid,
  apunte_id uuid,
  tipo text not null check (tipo in ('albaran', 'incidencia', 'etiqueta', 'apunte')),
  ruta text not null
);
create index fotos_entrega on fotos (entrega_id);

create table apuntes (
  id uuid primary key,
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null,
  tipo text not null check (tipo in ('rotura', 'merma', 'aviso')),
  producto text not null default '',
  cantidad numeric(12, 3) check (cantidad >= 0),
  unidad text not null default '',
  motivo text not null default '',
  creado_por uuid not null references perfiles,
  ocurrido_at timestamptz not null,
  foreign key (tienda_id, cadena_id) references tiendas (id, cadena_id)
);

create table costes_proveedor (
  proveedor_id uuid not null references proveedores on delete cascade,
  clave text not null, -- EAN, or the product name when the note has none
  cadena_id uuid not null references cadenas,
  nombre text not null,
  coste numeric(12, 4) not null,
  visto_at timestamptz not null default now(),
  primary key (proveedor_id, clave)
);

create table subidas_precio (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  entrega_id uuid not null references entregas on delete cascade,
  linea_id uuid not null references lineas on delete cascade,
  nombre text not null,
  antes numeric(12, 4) not null,
  ahora numeric(12, 4) not null
);

-- ---------------------------------------------------------------------------
-- What to do about it
-- ---------------------------------------------------------------------------

create table casos (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null references tiendas,
  entrega_id uuid not null unique references entregas,
  proveedor_id uuid references proveedores,
  estado text not null default 'por_redactar' check (estado in
    ('por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada', 'cobrada', 'descartada')),
  importe numeric(12, 2) not null default 0,
  -- Lines whose note carries no price: the total does not include them.
  sin_precio integer not null default 0,
  plazo date not null,
  asunto text not null default '',
  cuerpo text not null default '',
  redactado_por text check (redactado_por in ('ia', 'plantilla')),
  creado_at timestamptz not null default now(),
  enviada_at timestamptz,
  aprobada_por uuid references perfiles,
  abono text not null default ''
);
create index casos_cadena on casos (cadena_id, estado, plazo);

create table caso_lineas (
  caso_id uuid not null references casos on delete cascade,
  linea_id uuid not null references lineas,
  cadena_id uuid not null references cadenas,
  nombre text not null,
  unidad text not null,
  esperado numeric(12, 3) not null,
  contado numeric(12, 3) not null,
  danado numeric(12, 3) not null,
  importe numeric(12, 2),
  primary key (caso_id, linea_id)
);

create table tareas (
  id uuid primary key default gen_random_uuid(),
  cadena_id uuid not null references cadenas,
  tienda_id uuid not null references tiendas,
  linea_id uuid not null references lineas on delete cascade,
  dia date not null,
  producto text not null,
  motivo text not null,
  caducidad date not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecha', 'saltada')),
  quedan numeric(12, 3) check (quedan >= 0),
  accion text check (accion in ('rebajar', 'donar', 'tirar', 'nada')),
  hecha_por uuid references perfiles,
  hecha_at timestamptz,
  unique (linea_id, dia)
);
create index tareas_dia on tareas (tienda_id, dia);

-- Append-only: nobody, not even the functions below, updates or deletes a fact.
create table hechos (
  id bigint generated always as identity primary key,
  cadena_id uuid not null references cadenas,
  tienda_id uuid references tiendas,
  autor uuid references perfiles, -- null when the agent did it
  tipo text not null,
  entidad_id uuid not null,
  motivo text not null default '',
  datos jsonb not null default '{}',
  creado_at timestamptz not null default now()
);
create index hechos_entidad on hechos (entidad_id, id);

create function hechos_inmutables() returns trigger language plpgsql as $$
begin
  raise exception 'hechos is append-only';
end $$;
create trigger hechos_inmutables before update or delete on hechos
  for each row execute function hechos_inmutables();

-- ---------------------------------------------------------------------------
-- Reading: the office sees its chain, a store sees itself
-- ---------------------------------------------------------------------------

create function mi_cadena() returns uuid language sql stable security definer set search_path = public as
$$ select cadena_id from perfiles where id = auth.uid() $$;

create function veo_tienda(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfiles p join tiendas s on s.cadena_id = p.cadena_id
    where p.id = auth.uid() and s.id = t and (p.rol = 'oficina' or p.tienda_id = t)
  )
$$;

create function soy_oficina() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select rol = 'oficina' from perfiles where id = auth.uid()), false) $$;

alter table cadenas enable row level security;
alter table tiendas enable row level security;
alter table perfiles enable row level security;
alter table proveedores enable row level security;
alter table entregas enable row level security;
alter table lineas enable row level security;
alter table fotos enable row level security;
alter table apuntes enable row level security;
alter table costes_proveedor enable row level security;
alter table subidas_precio enable row level security;
alter table casos enable row level security;
alter table caso_lineas enable row level security;
alter table tareas enable row level security;
alter table hechos enable row level security;

create policy leer on cadenas for select to authenticated using (id = (select mi_cadena()));
create policy leer on tiendas for select to authenticated using (cadena_id = (select mi_cadena()));
create policy leer on perfiles for select to authenticated using (cadena_id = (select mi_cadena()));
create policy leer on proveedores for select to authenticated using (cadena_id = (select mi_cadena()));
create policy leer on entregas for select to authenticated using (veo_tienda(tienda_id));
create policy leer on lineas for select to authenticated
  using (exists (select 1 from entregas e where e.id = entrega_id and veo_tienda(e.tienda_id)));
create policy leer on fotos for select to authenticated using (
  exists (select 1 from entregas e where e.id = entrega_id and veo_tienda(e.tienda_id))
  or exists (select 1 from apuntes a where a.id = apunte_id and veo_tienda(a.tienda_id)));
create policy leer on apuntes for select to authenticated using (veo_tienda(tienda_id));
create policy leer on tareas for select to authenticated using (veo_tienda(tienda_id));
-- Prices and claims are office work.
create policy leer on costes_proveedor for select to authenticated using (cadena_id = (select mi_cadena()) and (select soy_oficina()));
create policy leer on subidas_precio for select to authenticated using (cadena_id = (select mi_cadena()) and (select soy_oficina()));
create policy leer on casos for select to authenticated using (cadena_id = (select mi_cadena()) and (select soy_oficina()));
create policy leer on caso_lineas for select to authenticated using (cadena_id = (select mi_cadena()) and (select soy_oficina()));
create policy leer on hechos for select to authenticated using (cadena_id = (select mi_cadena()) and (select soy_oficina()));

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Photos: private bucket, first folder = chain, second = store
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 8388608, array['image/jpeg'])
on conflict (id) do nothing;

create function veo_carpeta(nombre text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare partes text[] := string_to_array(nombre, '/');
begin
  return partes[1] = mi_cadena()::text and veo_tienda(partes[2]::uuid);
exception when invalid_text_representation then
  return false;
end $$;

create policy fotos_leer on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.veo_carpeta(name));
-- No update or delete policy: evidence cannot be replaced once uploaded.
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.veo_carpeta(name));

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------

create function yo() returns perfiles language plpgsql stable security definer set search_path = public as $$
declare p perfiles;
begin
  select * into p from perfiles where id = auth.uid();
  if p.id is null then raise exception 'sin perfil' using errcode = '42501'; end if;
  return p;
end $$;

/** Cost of one box: what the note charges for the line, split between its boxes. */
create function coste_caja(esperado numeric, precio numeric, importe numeric) returns numeric
language sql immutable as
$$ select case when importe is not null and esperado > 0 then importe / esperado else precio end $$;

create function guardar_fotos(p jsonb, cadena uuid, tienda uuid, entrega uuid, apunte uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p, '[]')) f
             where f->>'ruta' not like cadena || '/' || tienda || '/%') then
    raise exception 'foto fuera de la tienda' using errcode = '42501';
  end if;
  insert into fotos (id, cadena_id, entrega_id, apunte_id, linea_id, tipo, ruta)
  select (f->>'id')::uuid, cadena, entrega, apunte, (f->>'linea_id')::uuid, f->>'tipo', f->>'ruta'
  from jsonb_array_elements(coalesce(p, '[]')) f
  on conflict (id) do nothing;
end $$;

/** Opens the claim of a closed delivery, if something was missing or damaged. */
create function abrir_caso(e entregas) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid; total numeric; faltan_precios integer;
begin
  if not exists (select 1 from lineas where entrega_id = e.id and contado is not null
                 and (contado < esperado or danado > 0)) then return; end if;

  insert into casos (cadena_id, tienda_id, entrega_id, proveedor_id, plazo)
  -- Four days: the shortest term the plan found for packed goods (art. 336 C. Comercio).
  values (e.cadena_id, e.tienda_id, e.id, e.proveedor_id, (e.cerrada_at at time zone 'Europe/Madrid')::date + 4)
  returning id into c;

  insert into caso_lineas
  select c, l.id, l.cadena_id, l.nombre, l.unidad, l.esperado, l.contado, l.danado,
         round((greatest(l.esperado - l.contado, 0) + l.danado) * coste_caja(l.esperado, l.precio, l.importe), 2)
  from lineas l
  where l.entrega_id = e.id and l.contado is not null and (l.contado < l.esperado or l.danado > 0);

  select coalesce(sum(importe), 0), count(*) filter (where importe is null)
    into total, faltan_precios from caso_lineas where caso_id = c;
  update casos set importe = total, sin_precio = faltan_precios where id = c;

  insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo, datos)
  values (e.cadena_id, e.tienda_id, 'caso_abierto', c, 'La entrega se cerró con faltas o daños',
          jsonb_build_object('entrega', e.id, 'importe', total, 'sin_precio', faltan_precios));
end $$;

create function revisar_precios(e entregas) returns void
language plpgsql security definer set search_path = public as $$
declare l record; antes numeric; ahora numeric; k text;
begin
  if e.proveedor_id is null then return; end if;
  for l in select * from lineas where entrega_id = e.id order by orden loop
    ahora := coste_caja(l.esperado, l.precio, l.importe);
    if ahora is null or ahora = 0 then continue; end if;
    k := coalesce(nullif(l.ean, ''), lower(l.nombre));
    select coste into antes from costes_proveedor where proveedor_id = e.proveedor_id and clave = k;
    if antes is not null and ahora > antes * 1.02 then
      insert into subidas_precio (cadena_id, entrega_id, linea_id, nombre, antes, ahora)
      values (e.cadena_id, e.id, l.id, l.nombre, antes, ahora);
    end if;
    insert into costes_proveedor (proveedor_id, clave, cadena_id, nombre, coste)
    values (e.proveedor_id, k, e.cadena_id, l.nombre, ahora)
    on conflict (proveedor_id, clave) do update set coste = excluded.coste, nombre = excluded.nombre, visto_at = now();
  end loop;
end $$;

/** Saves the whole delivery as the phone has it. Safe to repeat: an old or repeated
 *  revision changes nothing, and a closed delivery can no longer be edited. */
create function guardar_entrega(p jsonb) returns text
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
    if previa.estado = 'cerrada' or previa.rev >= nueva_rev then return previa.estado; end if;
  end if;

  if trim(coalesce(p->>'proveedor', '')) <> '' then
    insert into proveedores (cadena_id, nombre) values (u.cadena_id, trim(p->>'proveedor'))
    on conflict (cadena_id, lower(nombre)) do nothing;
    select id into prov from proveedores where cadena_id = u.cadena_id and lower(nombre) = lower(trim(p->>'proveedor'));
  end if;

  insert into entregas (id, cadena_id, tienda_id, proveedor_id, proveedor, numero, fecha, estado, rev, iniciada_at, cerrada_at, creada_por)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, prov, trim(coalesce(p->>'proveedor', '')), coalesce(p->>'numero', ''),
          coalesce(p->>'fecha', ''), p->>'estado', nueva_rev, (p->>'iniciada_at')::timestamptz,
          case when p->>'estado' = 'cerrada' then coalesce((p->>'cerrada_at')::timestamptz, now()) end, u.id)
  on conflict (id) do update set
    proveedor_id = excluded.proveedor_id, proveedor = excluded.proveedor, numero = excluded.numero, fecha = excluded.fecha,
    estado = excluded.estado, rev = excluded.rev, cerrada_at = excluded.cerrada_at
  returning * into e;

  delete from lineas where entrega_id = e.id;
  insert into lineas (id, entrega_id, cadena_id, orden, nombre, ean, lote, caducidad, unidad, esperado, kilos, precio, importe,
                      confianza, contado, danado, modo, corregida)
  select (l->>'id')::uuid, e.id, u.cadena_id, n, l->>'nombre', coalesce(l->>'ean', ''), coalesce(l->>'lote', ''),
         (l->>'caducidad')::date, coalesce(l->>'unidad', ''), (l->>'esperado')::numeric, (l->>'kilos')::numeric,
         (l->>'precio')::numeric, (l->>'importe')::numeric, (l->>'confianza')::numeric, (l->>'contado')::numeric,
         coalesce((l->>'danado')::numeric, 0), l->>'modo', coalesce((l->>'corregida')::boolean, false)
  from jsonb_array_elements(coalesce(p->'lineas', '[]')) with ordinality as t (l, n);

  perform guardar_fotos(p->'fotos', u.cadena_id, u.tienda_id, e.id, null);

  -- The full document goes into the history, so every count can be traced afterwards.
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'entrega_' || e.estado, e.id, p);

  if e.estado = 'cerrada' then
    perform abrir_caso(e);
    perform revisar_precios(e);
  end if;
  return e.estado;
end $$;

create function guardar_apunte(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo();
begin
  if u.tienda_id is null then raise exception 'solo una tienda apunta' using errcode = '42501'; end if;
  insert into apuntes (id, cadena_id, tienda_id, tipo, producto, cantidad, unidad, motivo, creado_por, ocurrido_at)
  values ((p->>'id')::uuid, u.cadena_id, u.tienda_id, p->>'tipo', coalesce(p->>'producto', ''), (p->>'cantidad')::numeric,
          coalesce(p->>'unidad', ''), coalesce(p->>'motivo', ''), u.id, (p->>'ocurrido_at')::timestamptz)
  on conflict (id) do nothing;
  if not found then return; end if;
  perform guardar_fotos(p->'fotos', u.cadena_id, u.tienda_id, null, (p->>'id')::uuid);
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (u.cadena_id, u.tienda_id, u.id, 'apunte', (p->>'id')::uuid, p);
end $$;

create function responder_tarea(tarea uuid, cuantas numeric, que text) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); t tareas;
begin
  select * into t from tareas where id = tarea for update;
  if t.id is null or not veo_tienda(t.tienda_id) then raise exception 'tarea no encontrada' using errcode = '42501'; end if;
  if t.estado <> 'pendiente' then return; end if;
  update tareas set estado = case when cuantas is null then 'saltada' else 'hecha' end,
    quedan = cuantas, accion = que, hecha_por = u.id, hecha_at = now() where id = tarea;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (t.cadena_id, t.tienda_id, u.id, 'tarea_respondida', t.id, jsonb_build_object('quedan', cuantas, 'accion', que));
end $$;

/** A person moves a claim. Money only counts as recovered with the reference of the credit note. */
create function mover_caso(caso uuid, a text, texto_asunto text default null, texto_cuerpo text default null, ref_abono text default null)
returns void language plpgsql security definer set search_path = public as $$
declare u perfiles := yo(); c casos;
begin
  select * into c from casos where id = caso for update;
  if c.id is null or c.cadena_id <> u.cadena_id or u.rol <> 'oficina' then
    raise exception 'caso no encontrado' using errcode = '42501';
  end if;
  if not (case c.estado
    when 'por_aprobar' then a in ('enviada', 'descartada')
    when 'enviada' then a in ('prometida', 'rechazada', 'cobrada', 'descartada')
    when 'prometida' then a in ('cobrada', 'rechazada')
    when 'rechazada' then a in ('por_aprobar', 'descartada')
    else false end) then
    raise exception 'de % no se pasa a %', c.estado, a using errcode = '22023';
  end if;
  if a = 'cobrada' and trim(coalesce(ref_abono, '')) = '' then
    raise exception 'falta la referencia del abono' using errcode = '22023';
  end if;
  update casos set estado = a,
    asunto = coalesce(texto_asunto, asunto), cuerpo = coalesce(texto_cuerpo, cuerpo),
    enviada_at = case when a = 'enviada' then now() else enviada_at end,
    aprobada_por = case when a = 'enviada' then u.id else aprobada_por end,
    abono = coalesce(ref_abono, abono)
  where id = caso;
  insert into hechos (cadena_id, tienda_id, autor, tipo, entidad_id, datos)
  values (c.cadena_id, c.tienda_id, u.id, 'caso_' || a, c.id,
          jsonb_build_object('antes', c.estado, 'asunto', texto_asunto, 'cuerpo', texto_cuerpo, 'abono', ref_abono));
end $$;

create function correo_proveedor(proveedor uuid, correo text) returns void
language plpgsql security definer set search_path = public as $$
declare u perfiles := yo();
begin
  if u.rol <> 'oficina' then raise exception 'solo la oficina' using errcode = '42501'; end if;
  update proveedores set email = nullif(trim(correo), '') where id = proveedor and cadena_id = u.cadena_id;
end $$;

/** Products this supplier has failed on lately: the ones worth counting blind. */
create function fallos_proveedor(nombre_proveedor text) returns table (clave text)
language sql stable security definer set search_path = public as $$
  select distinct coalesce(nullif(l.ean, ''), lower(l.nombre))
  from lineas l join entregas e on e.id = l.entrega_id
  where e.cadena_id = mi_cadena() and lower(e.proveedor) = lower(trim(nombre_proveedor))
    and e.cerrada_at > now() - interval '60 days'
    and l.contado is not null and (l.contado < l.esperado or l.danado > 0)
$$;

-- ---------------------------------------------------------------------------
-- The agent (service role only)
-- ---------------------------------------------------------------------------

/** Picks what each store should look at today: at most five lots, the closest to expiry
 *  first and then the most valuable. Repeating it on the same day adds nothing. */
create function preparar_dia() returns integer
language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date; n integer;
begin
  with candidatos as (
    select l.*, e.tienda_id, row_number() over (
        partition by e.tienda_id order by l.caducidad, l.importe desc nulls last, l.id) as puesto
    from lineas l join entregas e on e.id = l.entrega_id
    where e.estado = 'cerrada' and l.caducidad between hoy and hoy + 2 and coalesce(l.contado, 0) - l.danado > 0
      -- Settled lots do not come back: someone already said there are none left, or acted on them.
      and not exists (select 1 from tareas t where t.linea_id = l.id
                      and (t.dia = hoy or t.quedan = 0 or t.accion in ('donar', 'tirar')))
  ), nuevas as (
    insert into tareas (cadena_id, tienda_id, linea_id, dia, producto, motivo, caducidad)
    select c.cadena_id, c.tienda_id, c.id, hoy, c.nombre,
           case c.caducidad - hoy when 0 then 'Caduca hoy' when 1 then 'Caduca mañana' else 'Caduca en 2 días' end
             || case when c.lote <> '' then ' · lote ' || c.lote else '' end,
           c.caducidad
    from candidatos c
    where c.puesto <= 5 - (select count(*) from tareas t where t.tienda_id = c.tienda_id and t.dia = hoy)
    on conflict (linea_id, dia) do nothing
    returning *
  ), registro as (
    insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo)
    select cadena_id, tienda_id, 'tarea_creada', id, motivo from nuevas
  )
  select count(*) into n from nuevas;
  return n;
end $$;

create function guardar_borrador(caso uuid, texto_asunto text, texto_cuerpo text, autor_texto text) returns void
language plpgsql security definer set search_path = public as $$
declare c casos;
begin
  update casos set asunto = texto_asunto, cuerpo = texto_cuerpo, redactado_por = autor_texto, estado = 'por_aprobar'
  where id = caso and estado = 'por_redactar' returning * into c;
  if c.id is null then return; end if;
  insert into hechos (cadena_id, tienda_id, tipo, entidad_id, motivo, datos)
  values (c.cadena_id, c.tienda_id, 'caso_redactado', c.id, 'Reclamación lista para que una persona la apruebe',
          jsonb_build_object('asunto', texto_asunto, 'cuerpo', texto_cuerpo, 'redactado_por', autor_texto));
end $$;

-- Postgres lets anyone run a new function: close that, then open only what the app uses.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function mi_cadena(), veo_tienda(uuid), soy_oficina(), veo_carpeta(text),
  guardar_entrega(jsonb), guardar_apunte(jsonb), responder_tarea(uuid, numeric, text),
  mover_caso(uuid, text, text, text, text), correo_proveedor(uuid, text), fallos_proveedor(text) to authenticated;
grant execute on function preparar_dia(), guardar_borrador(uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- The two gates of the phase: 80 % of deliveries recorded, median under 3 minutes
-- ---------------------------------------------------------------------------

create view metricas_tienda with (security_invoker = true) as
with cerradas as (
  select id, tienda_id, date_trunc('week', cerrada_at at time zone 'Europe/Madrid')::date as semana,
         extract(epoch from cerrada_at - iniciada_at) / 60 as minutos
  from entregas where estado = 'cerrada'
), tiempos as (
  select tienda_id, semana, count(*) as entregas,
         round(percentile_cont(0.5) within group (order by minutos)::numeric, 1) as minutos_mediana
  from cerradas group by tienda_id, semana
), lecturas as (
  select c.tienda_id, c.semana, round(100.0 * count(*) filter (where l.corregida) / count(*), 1) as correcciones_por_100
  from cerradas c join lineas l on l.entrega_id = c.id group by c.tienda_id, c.semana
)
select * from tiempos left join lecturas using (tienda_id, semana);
revoke all on metricas_tienda from anon, authenticated;
grant select on metricas_tienda to authenticated, service_role;
