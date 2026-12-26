import { useState } from 'react';
import Header from '../components/Header';
import { Body, Button, Campo, Footer } from '../components/ui';
import type { Entrega } from '../datos/tipos';

type Datos = Pick<Entrega, 'proveedor' | 'numero' | 'fecha'>;

export default function DatosAlbaran({ entrega, onBack, onSave }: { entrega: Entrega; onBack: () => void; onSave: (d: Datos) => void }) {
  const [d, setD] = useState<Datos>({ proveedor: entrega.proveedor, numero: entrega.numero, fecha: entrega.fecha });
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Datos del albarán" />
      <Body>
        <Campo label="Proveedor" value={d.proveedor} onChange={(proveedor) => setD({ ...d, proveedor })} />
        <Campo label="Número de albarán" value={d.numero} onChange={(numero) => setD({ ...d, numero })} />
        <Campo label="Fecha" value={d.fecha} onChange={(fecha) => setD({ ...d, fecha })} />
      </Body>
      <Footer>
        <Button onClick={() => onSave({ ...d, proveedor: d.proveedor.trim() })} disabled={!d.proveedor.trim()} style={{ flex: 1 }}>
          Guardar
        </Button>
      </Footer>
    </div>
  );
}
