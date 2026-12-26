import UI from '../ds';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconFlag, IconRotura, IconWarning } from '../components/icons';
import { Body, Button, Footer, Foto, IconButton, RADIUS, SectionTitle } from '../components/ui';
import { cajasN, type LineaEstado } from '../data/fixtures';
import type { Albaran } from '../services/reception';

type Props = {
  albaran: Albaran;
  linea: LineaEstado;
  index: number;
  total: number;
  palets: number;
  flagged: boolean;
  labelRead: boolean;
  labelPhoto: string | null;
  onBack: () => void;
  onToggleFlag: () => void;
  onCajas: (d: number) => void;
  onPalets: (d: number) => void;
  onRotura: () => void;
  onSave: () => void;
};

const SMALL = { font: '400 13px/1.35 var(--font-sans)', color: 'var(--muted-foreground)' };

export default function LineaForm(p: Props) {
  const { linea } = p;
  const diff = linea.real - linea.esperado;

  const diffTitle =
    diff < 0
      ? diff === -1
        ? 'Falta 1 caja frente al albarán'
        : `Faltan ${cajasN(-diff)} frente al albarán`
      : diff === 1
        ? 'Sobra 1 caja frente al albarán'
        : `Sobran ${cajasN(diff)} frente al albarán`;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={p.onBack}
        title={`Línea ${p.index + 1} de ${p.total}`}
        sub={`${p.albaran.numero} · ${p.albaran.proveedorCorto}`}
        right={
          <IconButton
            onClick={p.onToggleFlag}
            label="Marcar para el responsable"
            pressed={p.flagged}
            color={p.flagged ? 'var(--destructive)' : 'var(--muted-foreground)'}
          >
            <IconFlag />
          </IconButton>
        }
      />

      <Body>
        <div
          style={{
            border: '1px solid var(--border)',
            borderRadius: RADIUS,
            background: 'var(--card)',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <Foto src={p.labelPhoto} alt="Etiqueta" />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ font: '600 17px/1.2 var(--font-heading)', color: 'var(--foreground)', textWrap: 'pretty' }}>
                {linea.name}
              </div>
              <div style={SMALL}>EAN {linea.ean}</div>
              <div style={SMALL}>Lote {linea.lote}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
            {[
              ['Esperado', `${linea.esperado} cajas`],
              ['Uds/caja', String(linea.udsCaja)],
              ['Caducidad', linea.cad],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={SMALL}>{k}</div>
                <div style={{ font: '600 15px/1.2 var(--font-mono)', color: 'var(--foreground)' }}>{v}</div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div
              style={{
                font: '600 13px/1.35 var(--font-sans)',
                color: p.labelRead ? 'var(--primary)' : 'var(--destructive)',
              }}
            >
              {p.labelRead ? 'Leído de la etiqueta' : 'Etiqueta sin leer'}
            </div>
            <div style={SMALL}>
              {p.labelRead
                ? 'EAN y caducidad guardados en la ficha del producto'
                : 'Se muestran los datos del albarán. Vuelve atrás para repetir la foto.'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Cantidad real recibida</SectionTitle>
          <StepperRow
            label="Cajas"
            hint={`albarán: ${linea.esperado}`}
            value={linea.real}
            onDec={() => p.onCajas(-1)}
            onInc={() => p.onCajas(1)}
            alert={diff !== 0}
          />
          <StepperRow
            label="Unidades"
            hint={`calculado: ${linea.real} × ${linea.udsCaja}`}
            value={linea.real * linea.udsCaja}
            onDec={() => p.onCajas(-1)}
            onInc={() => p.onCajas(1)}
          />
        </div>

        {diff !== 0 && (
          <UI.Alert variant="destructive" style={{ fontSize: 13, padding: '12px 14px' }}>
            <IconWarning />
            <UI.AlertTitle>{diffTitle}</UI.AlertTitle>
            <UI.AlertDescription>
              Al guardar se abre incidencia con la foto de la etiqueta. Si viene dañado, regístralo como rotura.
            </UI.AlertDescription>
          </UI.Alert>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Palets del albarán</SectionTitle>
          <StepperRow
            label="Palets"
            hint="una vez por albarán"
            value={p.palets}
            onDec={() => p.onPalets(-1)}
            onInc={() => p.onPalets(1)}
          />
        </div>
      </Body>

      <Footer>
        <Button onClick={p.onRotura} variant="dangerOutline" icon={<IconRotura size={22} />}>
          Rotura
        </Button>
        <Button onClick={p.onSave} style={{ flex: 1 }}>
          {diff === 0 ? 'Guardar línea' : 'Guardar con incidencia'}
        </Button>
      </Footer>
    </div>
  );
}
