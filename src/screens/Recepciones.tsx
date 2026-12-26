import type { CSSProperties } from 'react';
import Header from '../components/Header';
import { IconConductor, IconRecepcionar, IconRecepciones } from '../components/icons';
import { Body, Button, Estado, Footer, ListRow, Segmented, TONO } from '../components/ui';
import { RECEPCIONES_ESPERADAS, type Esperada } from '../data/fixtures';

export type RecepcionesTab = 'hoy' | 'esp';

/** A reception of the day, ready to list. `onOpen` leads to its sheet or, if it is still open, to its lines. */
export type FilaRecepcion = Esperada & { albaran: string; onOpen: () => void };

type Fila = Esperada & { albaran?: string; onOpen?: () => void };

type Props = {
  hoy: FilaRecepcion[];
  tab: RecepcionesTab;
  onTab: (v: RecepcionesTab) => void;
  onBack?: () => void;
  onScan: () => void;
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
          <th scope="col" style={{ ...CELL, ...head }}>Hora</th>
          <th scope="col" style={{ ...CELL, ...head }}>Proveedor</th>
          {conAlbaran && <th scope="col" style={{ ...CELL, ...head }}>Albarán</th>}
          <th scope="col" style={{ ...CELL, ...head }}>{conAlbaran ? 'Líneas' : 'Frecuencia'}</th>
          <th scope="col" style={{ ...last, ...head }}>Estado</th>
        </tr>
      </thead>
      <tbody>
        {items.map((r) => (
          <tr
            key={r.proveedor + r.hora}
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

export default function Recepciones({ hoy, tab, onTab, onBack, onScan, wide }: Props) {
  const items: Fila[] = tab === 'esp' ? RECEPCIONES_ESPERADAS : hoy;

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
              { value: 'esp', label: 'Esperadas', count: RECEPCIONES_ESPERADAS.length, icon: <IconConductor size={20} /> },
            ]}
          />
        </div>
        {wide ? (
          <Tabla items={items} conAlbaran={tab === 'hoy'} />
        ) : (
          <div>
            {items.map((r, i) => (
              <ListRow
                key={r.proveedor + r.hora}
                onClick={r.onOpen}
                title={r.proveedor}
                sub={r.albaran ? `${r.albaran} · ${r.detalle}` : r.detalle}
                right={
                  <Estado tono={r.tono} meta={r.hora}>
                    {r.estado}
                  </Estado>
                }
                last={i === items.length - 1}
              />
            ))}
          </div>
        )}
      </Body>
      {!wide && (
        <Footer>
          <Button onClick={onScan} icon={<IconRecepcionar size={22} />} style={{ flex: 1 }}>
            Escanear un albarán
          </Button>
        </Footer>
      )}
    </div>
  );
}
