import { useState } from 'react';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconProducto } from '../components/icons';
import { Body, Button, Cifras, Footer, ListRow, Marca } from '../components/ui';
import { cantidad } from '../../supabase/functions/_shared/reglas';
import { signo } from '../datos/logica';
import type { Producto } from '../datos/tipos';

type Props = { producto: Producto; onBack: () => void; onSave: (cajas: number) => void };

/** Manual count, for when the shelf and the app disagree and nothing is pending. */
export default function Recuento({ producto, onBack, onSave }: Props) {
  const [contadas, setContadas] = useState<number | null>(null);
  const antes = producto.visto?.cajas ?? null;
  const diff = antes === null || contadas === null ? 0 : contadas - antes;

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
          sub={producto.eans[0] ? `EAN ${producto.eans[0]}` : 'Sin EAN'}
        />
        <Cifras
          items={[
            { label: 'Última vista', value: antes === null ? '–' : cantidad(antes) },
            { label: 'Contadas', value: contadas === null ? '–' : cantidad(contadas) },
            { label: 'Diferencia', value: antes === null || contadas === null ? '–' : signo(diff), alert: diff !== 0 },
          ]}
        />
        <StepperRow
          label="Cajas"
          hint="las que hay de verdad"
          value={contadas}
          onChange={setContadas}
          alert={diff !== 0}
        />
      </Body>
      <Footer>
        <Button onClick={onBack} variant="secondary">
          Cancelar
        </Button>
        <Button onClick={() => onSave(contadas!)} disabled={contadas === null} style={{ flex: 1 }}>
          Guardar recuento
        </Button>
      </Footer>
    </div>
  );
}
