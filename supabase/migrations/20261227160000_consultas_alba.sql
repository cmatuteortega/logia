-- What Alba looks up that a plain query cannot count well: products by name or barcode, the
-- differences nobody has reviewed and the amounts claimed. All of it runs with the permissions of
-- whoever asks.

/** For comparing what people type: no capitals and no accents. */
create function sin_acentos(t text) returns text language sql immutable set search_path = public as
$$ select translate(lower(t), 'áéíóúàèìòùâêîôûäëïöü', 'aeiouaeiouaeiouaeiou') $$;

/** Sheets that match any word of `texto`, the best match first; without it, the last ones seen.
 *  `visto` is the last figure anyone saw, by the same rules as the app: not a stock. */
create function buscar_productos(texto text default '', en_tienda uuid default null, tope integer default 15)
returns table (id uuid, nombre text, formato text, ean text, visto numeric, visto_at timestamptz, recontado boolean, tienda_id uuid,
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
    select l.producto_id, greatest(coalesce(l.revisado, l.contado) - coalesce(l.danado_revisado, l.danado), 0) as cajas,
           e.cerrada_at as at, false as recontado, e.tienda_id
    from lineas l join entregas e on e.id = l.entrega_id
    where e.estado = 'cerrada' and l.contado is not null
    union all select r.producto_id, r.cajas, r.ocurrido_at, true, r.tienda_id from recuentos r
    union all select t.producto_id, t.quedan, t.hecha_at, true, t.tienda_id from tareas t where t.quedan is not null
  ), ultima as (
    select distinct on (v.producto_id) v.* from vistas v join elegidos g on g.id = v.producto_id
    where en_tienda is null or v.tienda_id = en_tienda
    order by v.producto_id, v.at desc
  )
  select g.id, g.nombre, g.formato, (select min(x.ean) from producto_eans x where x.producto_id = g.id),
         u.cajas, u.at, u.recontado, u.tienda_id, c.caducidad, c.lote, count(*) over ()
  from elegidos g
  left join ultima u on u.producto_id = g.id
  left join lateral (
    select l.caducidad, l.lote from lineas l join entregas e on e.id = l.entrega_id
    where l.producto_id = g.id and e.estado = 'cerrada' and l.caducidad >= (now() at time zone 'Europe/Madrid')::date
      and (en_tienda is null or e.tienda_id = en_tienda)
    order by l.caducidad limit 1
  ) c on true
  order by g.aciertos desc, u.at desc nulls last, g.nombre
  limit least(greatest(tope, 1), 50)
$$;

/** Differences nobody has reviewed, from the same days the phone keeps. */
create function diferencias_abiertas(en_tienda uuid default null)
returns table (linea_id uuid, entrega_id uuid, tienda_id uuid, proveedor text, numero text, iniciada_at timestamptz,
               nombre text, esperado numeric, contado numeric, danado numeric, total bigint)
language sql stable security invoker set search_path = public as $$
  select l.id, e.id, e.tienda_id, e.proveedor, e.numero, e.iniciada_at, l.nombre, l.esperado, l.contado, l.danado, count(*) over ()
  from lineas l join entregas e on e.id = l.entrega_id
  where e.estado = 'cerrada' and e.cerrada_at > now() - interval '35 days'
    and l.contado <> l.esperado and l.revision is null and (en_tienda is null or e.tienda_id = en_tienda)
  order by e.iniciada_at desc, l.orden
  limit 50
$$;

create function importes_reclamados(en_tienda uuid default null, de_proveedor text default '')
returns table (estado text, casos bigint, importe numeric)
language sql stable security invoker set search_path = public as $$
  select c.estado, count(*), sum(c.importe)
  from casos c join entregas e on e.id = c.entrega_id
  where (en_tienda is null or c.tienda_id = en_tienda)
    and position(sin_acentos(coalesce(de_proveedor, '')) in sin_acentos(e.proveedor)) > 0
  group by c.estado
$$;

revoke execute on function sin_acentos(text), buscar_productos(text, uuid, integer), diferencias_abiertas(uuid),
  importes_reclamados(uuid, text) from public, anon;
grant execute on function sin_acentos(text), buscar_productos(text, uuid, integer), diferencias_abiertas(uuid),
  importes_reclamados(uuid, text) to authenticated;
