import { useState } from 'react';
import { cantidad, descuadre, euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { aNumero } from '../components/Stepper';
import { Aviso, Body, Button, Campo, Dato, Footer, SectionTitle } from '../components/ui';
import type { Entrega } from '../datos/tipos';

type Datos = Pick<Entrega, 'proveedor' | 'numero' | 'fecha' | 'total'>;

export default function DatosAlbaran({ entrega, onBack, onSave }: { entrega: Entrega; onBack: () => void; onSave: (d: Datos) => void }) {
  const [d, setD] = useState<Datos>({ proveedor: entrega.proveedor, numero: entrega.numero, fecha: entrega.fecha, total: entrega.total ?? null });
  const [total, setTotal] = useState(d.total ? String(d.total).replace('.', ',') : '');
  const impuestos = entrega.impuestos ?? [];
  const mal = descuadre(entrega.lineas, impuestos, d.total ?? null);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Datos del albarán" />
      <Body>
        <Campo label="Proveedor" value={d.proveedor} onChange={(proveedor) => setD({ ...d, proveedor })} />
        <Campo label="Número de albarán" value={d.numero} onChange={(numero) => setD({ ...d, numero })} />
        <Campo label="Fecha" value={d.fecha} onChange={(fecha) => setD({ ...d, fecha })} />
        <Campo
          label="Total con IVA (€)"
          inputMode="decimal"
          value={total}
          onChange={(t) => {
            setTotal(t);
            setD({ ...d, total: aNumero(t) || null });
          }}
        />
        {impuestos.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>IVA del albarán</SectionTitle>
            {impuestos.map((i) => (
              <div key={i.tipo} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                <Dato label="Tipo">{cantidad(i.tipo)} %</Dato>
                <Dato label="Base">{euros(i.base)}</Dato>
                <Dato label="Cuota">{euros(i.cuota)}</Dato>
              </div>
            ))}
          </div>
        )}
        {mal && (
          <Aviso titulo={`Las líneas suman ${euros(mal.suman)} y el albarán dice ${euros(mal.dice)}`}>
            {impuestos.length ? 'Sin IVA las dos cifras. ' : ''}Puede faltar una página o haber un importe mal leído.
          </Aviso>
        )}
      </Body>
      <Footer>
        <Button onClick={() => onSave({ ...d, proveedor: d.proveedor.trim() })} disabled={!d.proveedor.trim()} style={{ flex: 1 }}>
          Guardar
        </Button>
      </Footer>
    </div>
  );
}
