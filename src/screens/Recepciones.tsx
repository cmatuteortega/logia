import type { CSSProperties } from 'react';
import Header from '../components/Header';
import { IconConductor, IconRecepcionar, IconRecepciones } from '../components/icons';
import { Body, Button, Estado, Footer, ListRow, SectionTitle, Segmented, TONO, Vacio } from '../components/ui';
import type { Esperada, Tono } from '../datos/tipos';

export type RecepcionesTab = 'hoy' | 'esp';

/** A row ready to list. `onOpen` leads to its sheet or, if it is still open here, to its lines. */
export type FilaRecepcion = {
  id: string;
  proveedor: string;
  albaran?: string;
  detalle: string;
  estado: string;
  tono: Tono;
  hora: string;
  onOpen?: () => void;
};
type Fila = FilaRecepcion;

type Props = {
  hoy: FilaRecepcion[];
  anteriores: FilaRecepcion[];
  esperadas: Esperada[];
  tab: RecepcionesTab;
  onTab: (v: RecepcionesTab) => void;
  onBack?: () => void;
  /** Missing for whoever does not receive. */
  onScan?: () => void;
  /** Table layout, for the pane next to the side menu. */
  wide: boolean;
};

const CELL: CSSProperties = {
  height: 60,
  padding: '0 16px 0 0',
  borderBottom: '1px solid var(--border)',
  font: '400 14px/1.3 var(--font-sans)',
  color: 'var(--muted-foreground)',
  textAlign: 'left',
};

function Tabla({ items, conAlbaran }: { items: Fila[]; conAlbaran: boolean }) {
  const last = { ...CELL, paddingRight: 0, textAlign: 'right' as const };
  const head = { height: 40, font: '500 13px/1 var(--font-sans)' };
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th scope="col" style={{ ...CELL, ...head }}>{conAlbaran ? 'Hora' : 'Suele llegar'}</th>
          <th scope="col" style={{ ...CELL, ...head }}>Proveedor</th>
          {conAlbaran && <th scope="col" style={{ ...CELL, ...head }}>Albarán</th>}
          <th scope="col" style={{ ...CELL, ...head }}>{conAlbaran ? 'Líneas' : 'Frecuencia'}</th>
          <th scope="col" style={{ ...last, ...head }}>Estado</th>
        </tr>
      </thead>
      <tbody>
        {items.map((r) => (
          <tr
            key={r.id}
            onClick={r.onOpen}
            className={r.onOpen && 'press-ghost'}
            style={{ cursor: r.onOpen && 'pointer' }}
          >
            <td style={{ ...CELL, fontFamily: 'var(--font-mono)' }}>{r.hora}</td>
            <td style={{ ...CELL, font: '600 15px/1.3 var(--font-sans)', color: 'var(--foreground)' }}>
              {r.onOpen ? (
                <button
                  type="button"
                  style={{ border: 0, padding: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
                >
                  {r.proveedor}
                </button>
              ) : (
                r.proveedor
              )}
            </td>
            {conAlbaran && <td style={{ ...CELL, fontFamily: 'var(--font-mono)' }}>{r.albaran}</td>}
            <td style={CELL}>{r.detalle}</td>
            <td style={{ ...last, fontWeight: 600, color: TONO[r.tono] }}>{r.estado}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Lista = ({ items }: { items: Fila[] }) => (
  <div>
    {items.map((r, i) => (
      <ListRow
        key={r.id}
        onClick={r.onOpen}
        title={r.proveedor}
        sub={[r.albaran, r.detalle].filter(Boolean).join(' · ')}
        right={
          <Estado tono={r.tono} meta={r.hora}>
            {r.estado}
          </Estado>
        }
        last={i === items.length - 1}
      />
    ))}
  </div>
);

const hoyEs = () => new Date().toLocaleDateString('es-ES', { weekday: 'long' });

export default function Recepciones({ hoy, anteriores, esperadas, tab, onTab, onBack, onScan, wide }: Props) {
  const dia = hoyEs();
  const previstas: Fila[] = esperadas.map((e) => ({
    id: e.proveedor,
    proveedor: e.proveedor,
    detalle: `${e.veces} de los últimos ${e.semanas} ${dia}${/s$/.test(dia) ? '' : 's'} · ${e.lineas === 1 ? '1 línea habitual' : `${e.lineas} líneas habituales`}`,
    estado: e.veces === e.semanas ? 'Esperada' : 'Probable',
    tono: e.veces === e.semanas ? 'neutro' : 'apagado',
    hora: `~${e.hora}`,
  }));
  const items = tab === 'esp' ? previstas : hoy;
  const conAlbaran = tab === 'hoy';

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Recepciones" />
      <Body gap={8}>
        <div style={{ maxWidth: wide ? 360 : undefined }}>
          <Segmented
            label="Recepciones"
            value={tab}
            onChange={onTab}
            options={[
              { value: 'hoy', label: 'Hoy', count: hoy.length, icon: <IconRecepciones size={20} /> },
              { value: 'esp', label: 'Esperadas', count: previstas.length, icon: <IconConductor size={20} /> },
            ]}
          />
        </div>
        {items.length > 0 && (wide ? <Tabla items={items} conAlbaran={conAlbaran} /> : <Lista items={items} />)}
        {!items.length && (
          <Vacio>
            {tab === 'hoy' ? 'Todavía no ha entrado nada hoy.' : 'No se espera ninguna. Aparecen solas cuando un proveedor repite día de reparto.'}
          </Vacio>
        )}
        {tab === 'hoy' && anteriores.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <SectionTitle>Días anteriores</SectionTitle>
            {wide ? <Tabla items={anteriores} conAlbaran /> : <Lista items={anteriores} />}
          </div>
        )}
      </Body>
      {!wide && onScan && (
        <Footer>
          <Button onClick={onScan} icon={<IconRecepcionar size={22} />} style={{ flex: 1 }}>
            Escanear un albarán
          </Button>
        </Footer>
      )}
    </div>
  );
}
