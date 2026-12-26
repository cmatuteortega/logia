import UI from '../ds';
import Header from '../components/Header';
import { IconCheck, IconEtiqueta, IconFlag, IconRotura, IconWarning } from '../components/icons';
import { Body, Button, Estado, Footer, IconButton, ListRow, RADIUS } from '../components/ui';
import type { Albaran } from '../services/reception';
import type { LineaEstado } from '../data/fixtures';

type Props = {
  albaran: Albaran;
  lineas: LineaEstado[];
  sample: boolean;
  onRetry: () => void;
  flagged: boolean;
  onBack: () => void;
  onToggleFlag: () => void;
  onScan: (index: number) => void;
  onRotura: () => void;
  onClose: () => void;
};

function Marca({ linea, index }: { linea: LineaEstado; index: number }) {
  const exact = linea.real === linea.esperado;
  return (
    <span
      style={{
        width: 28,
        flexShrink: 0,
        display: 'flex',
        justifyContent: 'center',
        font: '500 15px/1 var(--font-mono)',
        color: !linea.done ? 'var(--muted-foreground)' : exact ? 'var(--primary)' : 'var(--destructive)',
      }}
    >
      {!linea.done ? index + 1 : exact ? <IconCheck size={22} strokeWidth={2.25} /> : <IconWarning size={22} />}
    </span>
  );
}

const diferencia = (l: LineaEstado) => {
  const d = l.real - l.esperado;
  return d === 0 ? 'Correcta' : d < 0 ? `${d === -1 ? 'Falta' : 'Faltan'} ${-d}` : `${d === 1 ? 'Sobra' : 'Sobran'} ${d}`;
};

export default function Lineas({ albaran, lineas, sample, onRetry, flagged, onBack, onToggleFlag, onScan, onRotura, onClose }: Props) {
  const done = lineas.filter((l) => l.done).length;
  const incidencias = lineas.filter((l) => l.done && l.real !== l.esperado).length;
  const total = lineas.length;
  const pend = total - done;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={albaran.proveedor}
        sub={`${albaran.numero} · ${albaran.fecha} · ${albaran.palets}`}
        right={
          <IconButton
            onClick={onToggleFlag}
            label="Marcar para el responsable"
            pressed={flagged}
            color={flagged ? 'var(--destructive)' : 'var(--muted-foreground)'}
          >
            <IconFlag />
          </IconButton>
        }
      />

      {sample && (
        <div
          style={{
            margin: '6px 16px 0',
            padding: '12px 12px 12px 16px',
            borderRadius: RADIUS,
            background: 'var(--destructive-soft)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--destructive)' }}>Datos de ejemplo</div>
            <div style={{ font: '400 13px/1.35 var(--font-sans)', color: 'var(--foreground)' }}>
              No se ha leído tu albarán. Estas líneas no son reales.
            </div>
          </div>
          <Button onClick={onRetry} variant="danger" style={{ height: 44, padding: '0 14px', fontSize: 14, flexShrink: 0 }}>
            Repetir foto
          </Button>
        </div>
      )}

      <div style={{ padding: '14px 16px 6px', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', font: '600 15px/1.2 var(--font-sans)' }}>
          <div style={{ color: 'var(--foreground)' }}>
            {done} de {total} líneas
          </div>
          {incidencias > 0 && (
            <div style={{ fontSize: 13, color: 'var(--destructive)' }}>
              {incidencias === 1 ? '1 incidencia' : `${incidencias} incidencias`}
            </div>
          )}
        </div>
        <UI.Progress value={total ? Math.round((done / total) * 100) : 0} />
      </div>

      <Body gap={0}>
        {lineas.map((l, i) => (
          <ListRow
            key={i}
            onClick={() => onScan(i)}
            chevron={false}
            lead={<Marca linea={l} index={i} />}
            title={l.name}
            sub={
              l.done
                ? `${l.real} de ${l.esperado} ${l.unidad}${l.cad ? ` · cad. ${l.cad}` : ''}`
                : `${l.esperado} ${l.unidad} previstas`
            }
            right={
              l.done ? (
                <Estado tono={l.real === l.esperado ? 'activo' : 'alerta'}>{diferencia(l)}</Estado>
              ) : (
                <IconEtiqueta />
              )
            }
            last={i === total - 1}
          />
        ))}
      </Body>

      <Footer>
        <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />}>
          Rotura
        </Button>
        <Button onClick={onClose} variant={pend === 0 ? 'primary' : 'secondary'} style={{ flex: 1, padding: '0 8px' }}>
          {pend === 0 ? 'Cerrar recepción' : `Cerrar con ${pend} sin escanear`}
        </Button>
      </Footer>
    </div>
  );
}
