import { useState } from 'react';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconProducto } from '../components/icons';
import { Body, Button, Cifras, Footer, ListRow, Marca, RADIUS, SectionTitle } from '../components/ui';
import { cantidad } from '../../supabase/functions/_shared/reglas';
import { signo, type Diferencia as TDiferencia } from '../datos/logica';
import type { Resultado } from '../datos/tipos';

type Motivo = 'proveedor' | 'rotura' | 'conteo';

type Props = {
  diferencia: TDiferencia;
  onBack: () => void;
  onProducto?: () => void;
  /** Missing for whoever cannot record a breakage in this store. */
  onRotura?: () => void;
  onSave: (resultado: Resultado, real: number) => void;
};

export default function Diferencia({ diferencia, onBack, onProducto, onRotura, onSave }: Props) {
  const { entrega, linea } = diferencia;
  const [motivo, setMotivo] = useState<Motivo>('proveedor');
  const [contadas, setContadas] = useState<number | null>(linea.esperado);
  const contado = linea.contado!;
  const diff = contado - linea.esperado;
  const faltan = diff < 0;

  const opciones: { id: Motivo; titulo: string; desc: string }[] = [
    faltan
      ? { id: 'proveedor', titulo: 'Faltan de verdad', desc: 'Se reclama al proveedor' }
      : { id: 'proveedor', titulo: 'Sobran de verdad', desc: 'Se queda anotado' },
    ...(faltan && onRotura
      ? [{ id: 'rotura' as const, titulo: 'Llegaron dañadas', desc: 'Se registran como rotura' }]
      : []),
    { id: 'conteo', titulo: 'Estaba mal contado', desc: 'Corrige la cantidad recibida' },
  ];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Revisar diferencia" sub={[entrega.numero, entrega.proveedor].filter(Boolean).join(' · ')} />
      <Body>
        <ListRow
          onClick={onProducto}
          lead={
            <Marca>
              <IconProducto />
            </Marca>
          }
          title={linea.nombre}
          sub={linea.ean ? `EAN ${linea.ean}` : 'Sin EAN'}
        />
        <Cifras
          items={[
            { label: 'Albarán', value: cantidad(linea.esperado) },
            { label: 'Contadas', value: cantidad(contado) },
            { label: 'Diferencia', value: signo(diff), alert: true },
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
              onChange={setContadas}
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
              motivo === 'conteo' ? onSave('corregida', contadas!) : onSave(faltan ? 'reclamada' : 'aceptada', contado)
            }
            disabled={motivo === 'conteo' && contadas === null}
            style={{ flex: 1 }}
          >
            Guardar revisión
          </Button>
        )}
      </Footer>
    </div>
  );
}
