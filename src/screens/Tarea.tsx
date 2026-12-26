import { useState } from 'react';
import { cantidad } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { Body, Button, Footer, SectionTitle, Segmented } from '../components/ui';
import type { Tarea as TTarea } from '../datos/tipos';

const ACCIONES = [
  { value: 'rebajar', label: 'Rebajar' },
  { value: 'donar', label: 'Donar' },
  { value: 'tirar', label: 'Tirar' },
  { value: 'nada', label: 'Dejar' },
] as const;

/** One question about a lot that is about to expire. */
export default function Tarea({ tarea, onBack, onSave }: { tarea: TTarea; onBack: () => void; onSave: (quedan: number | null, accion: string) => void }) {
  const [quedan, setQuedan] = useState<number | null>(null);
  const [accion, setAccion] = useState<(typeof ACCIONES)[number]['value']>('rebajar');
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={tarea.producto} sub={tarea.motivo} />
      <Body>
        <StepperRow label="¿Cuántas quedan?" hint="cajas; cero si ya no hay" value={quedan} onChange={setQuedan} />
        {!!quedan && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Qué hacemos con {quedan === 1 ? 'ella' : `las ${cantidad(quedan)}`}?</SectionTitle>
            <Segmented label="Qué hacer" value={accion} onChange={setAccion} options={[...ACCIONES]} />
          </div>
        )}
      </Body>
      <Footer>
        <Button onClick={() => onSave(null, 'nada')} variant="secondary">
          Saltar
        </Button>
        <Button onClick={() => onSave(quedan, quedan ? accion : 'nada')} disabled={quedan === null} style={{ flex: 1 }}>
          Guardar
        </Button>
      </Footer>
    </div>
  );
}
