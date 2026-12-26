import { useState } from 'react';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconProducto } from '../components/icons';
import { Body, Button, Cifras, Footer, ListRow, Marca, RADIUS, SectionTitle } from '../components/ui';
import type { Diferencia as TDiferencia, Producto, Resultado } from '../data/demo';

type Motivo = 'proveedor' | 'rotura' | 'conteo';

type Props = {
  diferencia: TDiferencia;
  producto: Producto;
  onBack: () => void;
  onProducto: () => void;
  onRotura: () => void;
  onSave: (resultado: Resultado, real: number) => void;
};

export default function Diferencia({ diferencia, producto, onBack, onProducto, onRotura, onSave }: Props) {
  const { recepcion, linea } = diferencia;
  const [motivo, setMotivo] = useState<Motivo>('proveedor');
  const [contadas, setContadas] = useState(linea.esperado);
  const diff = linea.real - linea.esperado;
  const faltan = diff < 0;

  const opciones: { id: Motivo; titulo: string; desc: string }[] = [
    faltan
      ? { id: 'proveedor', titulo: 'Faltan de verdad', desc: 'Se reclama al proveedor' }
      : { id: 'proveedor', titulo: 'Sobran de verdad', desc: 'Se avisa al proveedor' },
    ...(faltan
      ? [{ id: 'rotura' as const, titulo: 'Llegaron dañadas', desc: 'Se registran como rotura' }]
      : []),
    { id: 'conteo', titulo: 'Estaba mal contado', desc: 'Corrige la cantidad recibida' },
  ];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Revisar diferencia" sub={`${recepcion.albaran} · ${recepcion.proveedor}`} />
      <Body>
        <ListRow
          onClick={onProducto}
          lead={
            <Marca>
              <IconProducto />
            </Marca>
          }
          title={producto.nombre}
          sub={producto.ean ? `EAN ${producto.ean}` : 'Sin EAN'}
        />
        <Cifras
          items={[
            { label: 'Albarán', value: String(linea.esperado) },
            { label: 'Contadas', value: String(linea.real) },
            { label: 'Diferencia', value: faltan ? `−${-diff}` : `+${diff}`, alert: true },
          ]}
        />
        <div role="radiogroup" aria-label="¿Qué ha pasado?" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>¿Qué ha pasado?</SectionTitle>
          {opciones.map((o) => (
            <label
              key={o.id}
              style={{
                minHeight: 68,
                boxSizing: 'border-box',
                padding: '10px 16px',
                border: `1px solid ${motivo === o.id ? 'var(--primary)' : 'var(--border)'}`,
                borderRadius: RADIUS,
                background: 'var(--card)',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="motivo"
                checked={motivo === o.id}
                onChange={() => setMotivo(o.id)}
                style={{ width: 20, height: 20, margin: 0, accentColor: 'var(--primary)', flexShrink: 0 }}
              />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{o.titulo}</span>
                <span style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{o.desc}</span>
              </span>
            </label>
          ))}
          {motivo === 'conteo' && (
            <StepperRow
              label="Cajas"
              hint={`albarán: ${linea.esperado}`}
              value={contadas}
              onSet={setContadas}
              onDec={() => setContadas((n) => Math.max(0, n - 1))}
              onInc={() => setContadas((n) => n + 1)}
              alert={contadas !== linea.esperado}
            />
          )}
        </div>
      </Body>
      <Footer>
        <Button onClick={onBack} variant="secondary">
          Cancelar
        </Button>
        {motivo === 'rotura' ? (
          <Button onClick={onRotura} variant="danger" style={{ flex: 1 }}>
            Seguir con la rotura
          </Button>
        ) : (
          <Button
            onClick={() =>
              motivo === 'conteo' ? onSave('corregida', contadas) : onSave(faltan ? 'reclamada' : 'aceptada', linea.real)
            }
            style={{ flex: 1 }}
          >
            Guardar revisión
          </Button>
        )}
      </Footer>
    </div>
  );
}
