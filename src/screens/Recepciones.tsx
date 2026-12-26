import type { CSSProperties } from 'react';
import Header from '../components/Header';
import { IconConductor, IconRecepcionar, IconRecepciones } from '../components/icons';
import { Body, Button, Estado, Footer, ListRow, Segmented, TONO } from '../components/ui';
import { RECEPCIONES_ESPERADAS, RECEPCIONES_HOY, type Recepcion } from '../data/fixtures';

export type RecepcionesTab = 'hoy' | 'esp';

type Props = {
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

function Tabla({ items, conAlbaran }: { items: Recepcion[]; conAlbaran: boolean }) {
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
          <tr key={r.proveedor + r.hora}>
            <td style={{ ...CELL, fontFamily: 'var(--font-mono)' }}>{r.hora}</td>
            <td style={{ ...CELL, font: '600 15px/1.3 var(--font-sans)', color: 'var(--foreground)' }}>{r.proveedor}</td>
            {conAlbaran && <td style={{ ...CELL, fontFamily: 'var(--font-mono)' }}>{r.albaran}</td>}
            <td style={CELL}>{r.detalle}</td>
            <td style={{ ...last, fontWeight: 600, color: TONO[r.tono] }}>{r.estado}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Recepciones({ tab, onTab, onBack, onScan, wide }: Props) {
  const items = tab === 'esp' ? RECEPCIONES_ESPERADAS : RECEPCIONES_HOY;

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
              { value: 'hoy', label: 'Hoy', count: RECEPCIONES_HOY.length, icon: <IconRecepciones size={20} /> },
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
