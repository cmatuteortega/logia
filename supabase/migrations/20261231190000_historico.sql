-- Everything a chain has received, however long ago, and what it came to. Phones only keep the last
-- weeks: this is asked for with coverage, and only by the office.

create index entregas_cerrada on entregas (tienda_id, cerrada_at desc) where estado = 'cerrada';

/** What was thrown away, given, saved, broken and recovered, one row each, at cost. Taken out of
 *  `panel` so that any other period tells the same story. Nothing for whoever is not the office. */
create function movimientos() returns table (tienda_id uuid, at timestamptz, que text, euros numeric, cuenta boolean)
language sql stable security definer set search_path = public as $$
  with ts as (select id from tiendas where soy_oficina() and cadena_id = mi_cadena()),
  dichas as (
    select k.tienda_id, k.hecha_at, k.accion, coalesce(k.lote_id, k.linea_id) as cual,
           case when k.en = 'cajas' then k.quedan else k.quedan / k.uds_caja end as cajas,
           coste_de(coalesce(k.linea_id, x.linea_id), k.producto_id) as coste
    from tareas k left join lotes x on x.id = k.lote_id
    where k.tienda_id in (select id from ts) and k.quedan is not null
  ), seguidas as (
    select d.*, lag(d.accion) over w as antes, lag(d.cajas) over w as antes_cajas from dichas d window w as (partition by d.cual order by d.hecha_at)
  )
  select s.tienda_id, s.hecha_at, 'tirado', s.cajas * s.coste, true from seguidas s where s.accion = 'tirar'
  union all select s.tienda_id, s.hecha_at, 'donado', s.cajas * s.coste, true from seguidas s where s.accion = 'donar'
  union all select s.tienda_id, s.hecha_at, 'salvado', greatest(s.antes_cajas - s.cajas, 0) * s.coste, s.antes_cajas is distinct from s.cajas
    from seguidas s where s.antes = 'rebajar'
  union all select r.tienda_id, r.ocurrida_at, 'roto', r.cajas * coste_de(r.linea_id, r.producto_id), true
    from roturas r where r.tienda_id in (select id from ts) and r.estado <> 'rechazada' and r.origen = 'balda'
  union all select c.tienda_id, h.creado_at, 'cobrado', c.importe, true
    from casos c join hechos h on h.entidad_id = c.id and h.tipo = 'caso_cobrada' where c.tienda_id in (select id from ts)
$$;

/** Same figures as before, now from `movimientos`. */
create or replace function panel() returns table (periodo text, tienda_id uuid, entregas integer, incidencias integer, por_cobrar numeric, cobrado numeric,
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
  sumas as (select * from movimientos())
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

/** Closed deliveries between two days, both included. `importe` is what the note adds up to before
 *  taxes, null when some line came without its amount. */
create function recibidas(desde date, hasta date, en_tienda uuid) returns table (id uuid, tienda_id uuid, proveedor text, numero text, recibida_at timestamptz,
  lineas integer, incidencias integer, importe numeric, sumado numeric)
language sql stable security definer set search_path = public as $$
  select e.id, e.tienda_id, coalesce(p.nombre, e.proveedor), e.numero, e.cerrada_at, x.lineas, x.incidencias, case when x.completo then x.sumado end, x.sumado
  from entregas e
  left join proveedores p on p.id = e.proveedor_id
  cross join lateral (
    select count(*)::integer as lineas, coalesce(sum(l.importe), 0) as sumado, coalesce(bool_and(l.importe is not null), false) as completo,
           (count(*) filter (where l.contado is not null and (coalesce(l.revisado, l.contado) <> l.esperado or coalesce(l.danado_revisado, l.danado) > 0)))::integer as incidencias
    from lineas l where l.entrega_id = e.id
  ) x
  where e.estado = 'cerrada' and e.tienda_id in (select t.id from tiendas t where soy_oficina() and t.cadena_id = mi_cadena())
    and (en_tienda is null or e.tienda_id = en_tienda)
    and e.cerrada_at >= desde::timestamp at time zone 'Europe/Madrid' and e.cerrada_at < (hasta + 1)::timestamp at time zone 'Europe/Madrid'
$$;

/** The same as before without its own search_path, which kept Postgres from inlining it: over a year
 *  of lines that was seconds. It only uses what Postgres brings. */
create or replace function sin_acentos(t text) returns text language sql immutable as
$$ select translate(lower(t), 'áéíóúàèìòùâêîôûäëïöü', 'aeiouaeiouaeiouaeiou') $$;

/** Numbers and lots get written with and without dashes. Inlined too. */
create function sin_guiones(t text) returns text language sql immutable as
$$ select translate(lower(t), ' -./_:#', '') $$;

/** `texto`: supplier, number of the note, product, barcode or lot. `coincide` is the line it was
 *  found in, when it is not the supplier or the number. */
create function historico(desde date, hasta date, texto text default '', en_tienda uuid default null, solo_incidencias boolean default false, tope integer default 30)
returns table (id uuid, tienda_id uuid, proveedor text, numero text, recibida_at timestamptz, lineas integer, incidencias integer, importe numeric, coincide text, total bigint)
language sql stable security definer set search_path = public as $$
  with q as (select sin_acentos(trim(coalesce(texto, ''))) as t, sin_guiones(coalesce(texto, '')) as n)
  select r.id, r.tienda_id, r.proveedor, r.numero, r.recibida_at, r.lineas, r.incidencias, r.importe,
         case when not d.directa then x.dice end, count(*) over ()
  from recibidas(desde, hasta, en_tienda) r cross join q
  cross join lateral (
    select q.t = '' or position(q.t in sin_acentos(r.proveedor)) > 0 or (q.n <> '' and position(q.n in sin_guiones(r.numero)) > 0) as directa
  ) d
  left join lateral (
    select l.nombre || case when o.lote <> '' then ' · lote ' || o.lote else '' end as dice
    from lineas l
    cross join lateral (select l.lote union select k.lote from lotes k where k.linea_id = l.id) o (lote)
    where not d.directa and l.entrega_id = r.id
      and (position(q.t in sin_acentos(l.nombre)) > 0 or l.ean = q.t or (q.n <> '' and position(q.n in sin_guiones(o.lote)) > 0))
    order by (q.n <> '' and position(q.n in sin_guiones(o.lote)) > 0) desc, l.orden, o.lote limit 1
  ) x on true
  where (d.directa or x.dice is not null) and (not solo_incidencias or r.incidencias > 0)
  order by r.recibida_at desc, r.id
  limit least(greatest(tope, 1), 300)
$$;

/** What a period comes to. Claims go with the delivery they are about, so what was claimed and what
 *  has come back can be compared; the rest, with the day it happened. Nothing by person. */
create function datos_historico(desde date, hasta date, en_tienda uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as materialized (
    select e.*, to_char(e.recibida_at at time zone 'Europe/Madrid', 'YYYY-MM') as mes,
           case when c.enviada_at is not null then coalesce(c.reclamado, c.importe) else 0 end as pedido, case when c.estado = 'cobrada' then c.importe else 0 end as vuelto
    from recibidas(desde, hasta, en_tienda) e left join casos c on c.entrega_id = e.id and c.estado <> 'descartada'
  ), m as materialized (
    select x.*, to_char(x.at at time zone 'Europe/Madrid', 'YYYY-MM') as mes from movimientos() x
    where (en_tienda is null or x.tienda_id = en_tienda) and x.que <> 'cobrado'
      and x.at >= desde::timestamp at time zone 'Europe/Madrid' and x.at < (hasta + 1)::timestamp at time zone 'Europe/Madrid'
  ), fallos as (
    select max(l.nombre) as nombre, count(*) as veces,
           sum(greatest(l.esperado - coalesce(l.revisado, l.contado), 0) + coalesce(l.danado_revisado, l.danado)) as cajas
    from r join lineas l on l.entrega_id = r.id
    where l.contado is not null and (coalesce(l.revisado, l.contado) < l.esperado or coalesce(l.danado_revisado, l.danado) > 0)
    group by coalesce(l.producto_id::text, lower(l.nombre))
  ), porprov as (
    select proveedor, count(*) as entregas, count(*) filter (where incidencias > 0) as incidencias, sum(sumado) as comprado, sum(pedido) as reclamado, sum(vuelto) as cobrado
    from r group by proveedor
  ), pormes as (
    select mes, sum(n) as entregas, sum(malas) as incidencias, round(sum(comprado), 2) as comprado, round(sum(tirado), 2) as tirado, round(sum(salvado), 2) as salvado
    from (select mes, 1 as n, (incidencias > 0)::integer as malas, sumado as comprado, 0 as tirado, 0 as salvado from r
          union all select mes, 0, 0, 0, case when que = 'tirado' then coalesce(euros, 0) else 0 end, case when que = 'salvado' then coalesce(euros, 0) else 0 end from m) x
    group by mes
  )
  select (select jsonb_build_object(
      'entregas', count(*), 'incidencias', count(*) filter (where incidencias > 0), 'comprado', coalesce(sum(sumado), 0), 'sin_importe', count(*) filter (where importe is null),
      'reclamado', coalesce(sum(pedido), 0), 'cobrado', coalesce(sum(vuelto), 0)) from r)
    || (select jsonb_build_object(
      'tirado', round(coalesce(sum(euros) filter (where que = 'tirado'), 0), 2), 'donado', round(coalesce(sum(euros) filter (where que = 'donado'), 0), 2),
      'salvado', round(coalesce(sum(euros) filter (where que = 'salvado'), 0), 2), 'roto', round(coalesce(sum(euros) filter (where que = 'roto'), 0), 2),
      'sin_precio', count(*) filter (where cuenta and euros is null)) from m)
    || jsonb_build_object(
      'meses', coalesce((select jsonb_agg(to_jsonb(x) order by x.mes desc) from pormes x), '[]'),
      'proveedores', coalesce((select jsonb_agg(to_jsonb(x) order by x.reclamado desc, x.comprado desc, x.proveedor) from (select * from porprov order by reclamado desc, comprado desc, proveedor limit 40) x), '[]'),
      'productos', coalesce((select jsonb_agg(to_jsonb(x) order by x.veces desc, x.cajas desc, x.nombre) from (select * from fallos order by veces desc, cajas desc, nombre limit 10) x), '[]'))
$$;

revoke execute on function movimientos(), recibidas(date, date, uuid), sin_guiones(text), historico(date, date, text, uuid, boolean, integer),
  datos_historico(date, date, uuid) from public, anon, authenticated;
grant execute on function historico(date, date, text, uuid, boolean, integer), datos_historico(date, date, uuid) to authenticated;
