import { QUE_TEXTO, type Medida, type Que } from '../../supabase/functions/_shared/reglas';
import { StepperRow } from './Stepper';
import { Segmented } from './ui';

/** What to count in, until somebody says otherwise: on a shelf there are units, not boxes. */
export const medidaInicial = (uds_caja: number | null | undefined, ultima?: Medida | null): Medida => ultima ?? (uds_caja && uds_caja > 1 ? 'uds' : 'cajas');

export const QUE_OPCIONES = (ques: readonly Que[]) => ques.map((value) => ({ value, label: QUE_TEXTO[value] }));

type Props = {
  label: string;
  hint?: string;
  value: number | null;
  en: Medida;
  /** Units in a box, when some note said so. */
  uds_caja?: number | null;
  onChange: (n: number | null) => void;
  onMedida: (en: Medida) => void;
  alert?: boolean;
};

/** A quantity in units or in boxes. */
export default function Cuantas({ label, hint, value, en, uds_caja, onChange, onMedida, alert }: Props) {
  const de = en === 'uds' ? `unidades sueltas${uds_caja ? ` · ${uds_caja} por caja` : ''}` : '0,5 si es media caja';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Segmented
        label="Contar en"
        value={en}
        onChange={onMedida}
        options={[
          { value: 'uds', label: 'Unidades' },
          { value: 'cajas', label: 'Cajas' },
        ]}
      />
      <StepperRow label={label} hint={[hint, de].filter(Boolean).join(' · ')} value={value} onChange={(n) => onChange(n !== null && en === 'uds' ? Math.round(n) : n)} alert={alert} />
    </div>
  );
}
