import Header from '../components/Header';
import { IconCaducidades, IconCantidades } from '../components/icons';
import { Body, Estado, ListRow, Segmented, TONO } from '../components/ui';
import { REV_CADUCIDADES, REV_CANTIDADES, SIN_REVISAR } from '../data/fixtures';

export type RevKind = 'cant' | 'cad';

export default function Revisar({
  kind,
  onKind,
  onBack,
}: {
  kind: RevKind;
  onKind: (k: RevKind) => void;
  onBack: () => void;
}) {
  const items = kind === 'cad' ? REV_CADUCIDADES : REV_CANTIDADES;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Revisar" />
      <Body gap={8}>
        <Segmented
          label="Qué revisar"
          value={kind}
          onChange={onKind}
          options={[
            { value: 'cant', label: 'Cantidades', count: SIN_REVISAR, icon: <IconCantidades size={20} /> },
            { value: 'cad', label: 'Caducidades', count: REV_CADUCIDADES.length, icon: <IconCaducidades size={20} /> },
          ]}
        />
        <div>
          {items.map((r, i) => (
            <ListRow
              key={r.producto + r.albaran}
              lead={
                <span style={{ width: 42, flexShrink: 0, font: '600 18px/1.2 var(--font-mono)', color: TONO[r.tono] }}>
                  {r.marca}
                </span>
              }
              title={r.producto}
              sub={
                <>
                  {r.detalle}
                  <br />
                  {r.albaran}
                </>
              }
              right={<Estado tono={r.tono}>{r.estado}</Estado>}
              last={i === items.length - 1}
            />
          ))}
        </div>
      </Body>
    </div>
  );
}
