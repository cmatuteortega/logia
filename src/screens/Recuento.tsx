import { useState } from 'react';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconProducto } from '../components/icons';
import { Body, Button, Cifras, Footer, ListRow, Marca } from '../components/ui';
import type { Producto } from '../data/demo';

type Props = { producto: Producto; onBack: () => void; onSave: (cajas: number) => void };

/** Manual count, for when the shelf and the app disagree and nothing is pending. */
export default function Recuento({ producto, onBack, onSave }: Props) {
  const [contadas, setContadas] = useState(producto.cajas);
  const diff = contadas - producto.cajas;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Volver a contar" />
      <Body>
        <ListRow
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
            { label: 'Según la app', value: String(producto.cajas) },
            { label: 'Contadas', value: String(contadas) },
            { label: 'Diferencia', value: diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0', alert: diff !== 0 },
          ]}
        />
        <StepperRow
          label="Cajas"
          hint="las que hay de verdad"
          value={contadas}
          onSet={setContadas}
          onDec={() => setContadas((n) => Math.max(0, n - 1))}
          onInc={() => setContadas((n) => n + 1)}
          alert={diff !== 0}
        />
      </Body>
      <Footer>
        <Button onClick={onBack} variant="secondary">
          Cancelar
        </Button>
        <Button onClick={() => onSave(contadas)} style={{ flex: 1 }}>
          {diff === 0 ? 'Confirmar cantidad' : 'Corregir cantidad'}
        </Button>
      </Footer>
    </div>
  );
}
