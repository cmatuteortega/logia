import { useState } from 'react';
import type { Medida } from '../../supabase/functions/_shared/reglas';
import Camera from './Camera';
import Cuantas, { medidaInicial } from '../components/Cuantas';
import Header from '../components/Header';
import { IconFoto, IconProducto } from '../components/icons';
import { Aviso, Body, Button, Campo, Footer, ListRow, Marca } from '../components/ui';
import { ErrorLectura, useFuente } from '../datos/fuente';
import { hoyIso } from '../datos/logica';
import type { Producto } from '../datos/tipos';

export type FechaApuntada = { caducidad: string; lote: string; cuantas: number; en: Medida; uds_caja: number | null };

type Props = {
  producto: Producto;
  uds_caja: number | null;
  /** What Alba understood. */
  inicial?: { caducidad?: string | null; lote?: string; cuantas?: number | null; en?: Medida | null };
  onBack: () => void;
  onSave: (f: FechaApuntada) => void;
};

/** The date of something already on the shelf, that no delivery brought written. */
export default function Fecha({ producto, uds_caja, inicial = {}, onBack, onSave }: Props) {
  const fuente = useFuente();
  const [caducidad, setCaducidad] = useState(inicial.caducidad ?? '');
  const [lote, setLote] = useState(inicial.lote ?? '');
  const [cuantas, setCuantas] = useState<number | null>(inicial.cuantas ?? null);
  const [en, setEn] = useState<Medida>(inicial.en ?? medidaInicial(uds_caja, producto.visto?.en === 'uds' ? 'uds' : null));
  const [camara, setCamara] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const leer = async (foto: Blob | null) => {
    setCamara(false);
    setLeyendo(true);
    setAviso(null);
    try {
      const r = await fuente.leerEtiqueta(foto, producto.nombre);
      if (r.caducidad) setCaducidad(r.caducidad);
      if (r.lote) setLote(r.lote);
      if (!r.caducidad) setAviso('No se ve la fecha en la foto. Escríbela.');
    } catch (e) {
      setAviso(e instanceof ErrorLectura && e.fallo === 'sin_conexion' ? 'Sin conexión no se puede leer. Escribe la fecha.' : 'No se ha podido leer. Escribe la fecha.');
    }
    setLeyendo(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Apuntar una caducidad" />
      <Body>
        <ListRow lead={<Marca><IconProducto /></Marca>} title={producto.nombre} sub={producto.eans[0] ? `EAN ${producto.eans[0]}` : 'Sin EAN'} />
        <Button onClick={() => setCamara(true)} disabled={leyendo} variant="secondary" icon={<IconFoto size={22} />}>
          {leyendo ? 'Leyendo la fecha…' : 'Leer la fecha con una foto'}
        </Button>
        {aviso && <Aviso titulo={aviso} />}
        <Campo label="Caducidad" type="date" value={caducidad} onChange={setCaducidad} />
        {caducidad && caducidad < hoyIso() && <Aviso tono="alerta" titulo="Esa fecha ya ha pasado">Si es correcta, retíralo de la venta: al guardar te preguntaremos qué se hace.</Aviso>}
        <Cuantas label="¿Cuántas hay?" hint="con esa fecha" value={cuantas} en={en} uds_caja={uds_caja} onChange={setCuantas} onMedida={setEn} />
        <Campo label="Lote (opcional)" value={lote} onChange={(t) => setLote(t.slice(0, 40))} />
      </Body>
      <Footer>
        <Button onClick={() => onSave({ caducidad, lote: lote.trim(), cuantas: cuantas!, en, uds_caja })} disabled={!caducidad || !cuantas || leyendo} style={{ flex: 1 }}>
          Guardar la fecha
        </Button>
      </Footer>
      {camara && <Camera mode="etiqueta" title={producto.nombre} subtitle="Que se lea la fecha" onBack={() => setCamara(false)} onShoot={(b) => void leer(b)} />}
    </div>
  );
}
