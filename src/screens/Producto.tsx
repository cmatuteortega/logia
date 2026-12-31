import { useState } from 'react';
import Header from '../components/Header';
import { IconRecepciones, IconRevisar, IconRotura, IconWarning } from '../components/icons';
import { Body, Button, Dato, Estado, Footer, Foto, LinkButton, ListRow, RADIUS, SectionTitle, Segmented, Vacio } from '../components/ui';
import { cantidad, medida } from '../../supabase/functions/_shared/reglas';
import { cadTexto, cajasN, caducidades, contadoDe, diaTexto, entradasDe, estadoLinea, hora, IMPUTA, porRevisar, textoDiferencia, type Diferencia } from '../datos/logica';
import type { Datos, Producto as TProducto } from '../datos/tipos';
import { ESTADO_ROTURA } from './Rotura';

type Props = {
  datos: Datos;
  producto: TProducto;
  onBack: () => void;
  onRecepcion: (id: string) => void;
  /** Missing for whoever does not decide on them. */
  onDiferencia?: (d: Diferencia) => void;
  onLote: (clave: string) => void;
  onAbrirRotura: (id: string) => void;
  /** Missing for whoever does not work in a store. */
  onRecuento?: () => void;
  onFecha?: () => void;
  onRotura?: () => void;
};

export default function Producto({ datos, producto, onBack, onRecepcion, onDiferencia, onLote, onAbrirRotura, onRecuento, onFecha, onRotura }: Props) {
  const [tab, setTab] = useState<'rec' | 'rot'>('rec');
  const entradas = entradasDe(datos, producto);
  const roturas = datos.roturas.filter((r) => r.producto_id === producto.id);
  const pendientes = onDiferencia ? entradas.filter((e) => porRevisar(e.entrega, e.linea)) : [];
  const fechas = caducidades(datos).filter((c) => c.lote.producto_id === producto.id);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Producto" />
      <Body gap={16}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <Foto foto={producto.foto} alt="Etiqueta del producto" size={72} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <h2 style={{ margin: 0, font: '400 20px/1.2 var(--font-heading)', color: 'var(--foreground)' }}>
              {producto.nombre}
            </h2>
            <div style={{ font: '400 13px/1.35 var(--font-sans)', color: 'var(--muted-foreground)' }}>
              {producto.eans.length ? `EAN ${producto.eans.join(' · ')}` : 'Sin EAN'}
              <br />
              {producto.formato}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Dato label="Última cantidad vista">
            {producto.visto ? `${medida(producto.visto.cuantas, producto.visto.en)} · ${diaTexto(producto.visto.at)}` : 'Sin contar'}
          </Dato>
          <Dato label="Próxima caducidad">
            {producto.cad ? `${cadTexto(producto.cad)}${producto.lote ? ` · ${producto.lote}` : ''}` : 'Sin leer'}
          </Dato>
        </div>

        {pendientes.map((e) => (
          <button
            key={e.linea.id}
            type="button"
            onClick={() => onDiferencia?.(e)}
            className="press"
            style={{
              border: 0,
              padding: '12px 14px',
              borderRadius: RADIUS,
              background: 'var(--destructive-soft)',
              color: 'var(--destructive)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <IconWarning size={22} />
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ font: '600 15px/1.2 var(--font-sans)' }}>
                {textoDiferencia(e.linea.esperado, e.linea.contado!)} sin revisar
              </span>
              <span style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--foreground)' }}>
                {e.entrega.numero || e.entrega.proveedor} · {diaTexto(e.entrega.cerrada_at!)} {hora(e.entrega.cerrada_at!)}
              </span>
            </span>
          </button>
        ))}

        {(onFecha || fechas.length > 0) && (
          <div>
            <SectionTitle right={onFecha && <LinkButton onClick={onFecha}>Apuntar una fecha</LinkButton>}>Caducidades</SectionTitle>
            {fechas.map((c, i) => (
              <ListRow key={c.lote.clave} onClick={() => onLote(c.lote.clave)} title={cadTexto(c.lote.caducidad)} sub={c.detalle} right={<Estado tono={c.tono}>{c.estado}</Estado>} last={i === fechas.length - 1} />
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Segmented
            label="Historial"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'rec', label: 'Recepciones', count: entradas.length, icon: <IconRecepciones size={20} /> },
              { value: 'rot', label: 'Roturas', count: roturas.length, icon: <IconRotura size={20} /> },
            ]}
          />
          {tab === 'rec' &&
            (entradas.length ? (
              entradas.map(({ entrega, linea }, i) => {
                const e = estadoLinea(linea);
                return (
                  <ListRow
                    key={linea.id}
                    onClick={() => onRecepcion(entrega.id)}
                    title={entrega.proveedor}
                    sub={[diaTexto(entrega.cerrada_at!), entrega.numero].filter(Boolean).join(' · ')}
                    right={
                      <Estado
                        tono={e.tono}
                        meta={linea.contado === null ? `${cantidad(linea.esperado)} previstas` : `${cantidad(contadoDe(linea)!)} de ${cantidad(linea.esperado)}`}
                      >
                        {e.texto}
                      </Estado>
                    }
                    last={i === entradas.length - 1}
                  />
                );
              })
            ) : (
              <Vacio>Todavía no ha entrado en ninguna recepción.</Vacio>
            ))}
          {tab === 'rot' &&
            (roturas.length ? (
              roturas.map((r, i) => (
                <ListRow
                  key={r.id}
                  onClick={() => onAbrirRotura(r.id)}
                  title={r.motivo}
                  sub={`${diaTexto(r.ocurrida_at)} · imputa ${IMPUTA[r.origen]}`}
                  right={
                    <Estado tono={r.estado === 'pendiente' ? 'neutro' : 'apagado'} meta={cajasN(r.cajas)}>
                      {ESTADO_ROTURA[r.estado]}
                    </Estado>
                  }
                  last={i === roturas.length - 1}
                />
              ))
            ) : (
              <Vacio>Sin roturas registradas.</Vacio>
            ))}
        </div>
      </Body>
      {(pendientes.length > 0 || onRecuento) && <Footer>
        {onRotura && (
          <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />} style={{ flex: '1 1 0' }}>
            Roturar
          </Button>
        )}
        <Button
          onClick={() => (pendientes.length ? onDiferencia?.(pendientes[0]) : onRecuento?.())}
          icon={<IconRevisar size={22} />}
          style={{ flex: '1 1 0' }}
        >
          {pendientes.length ? 'Revisar' : 'Contar'}
        </Button>
      </Footer>}
    </div>
  );
}
