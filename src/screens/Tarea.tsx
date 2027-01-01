import { useState } from 'react';
import { medida, type Medida, type Que } from '../../supabase/functions/_shared/reglas';
import Cuantas, { medidaInicial, QUE_OPCIONES } from '../components/Cuantas';
import Header from '../components/Header';
import { Aviso, Body, Button, Campo, Dato, Footer, LinkButton, SectionTitle, Segmented } from '../components/ui';
import { cadTexto, diasTexto, diaTexto, ultimaTexto, type LoteVivo } from '../datos/logica';

export type Respuesta = { cuantas: number | null; en: Medida; que: Que; descuento: number | null; /** Who it is given to. */ entidad: string };

type Props = {
  lote: LoteVivo;
  /** What the chain usually marks down. */
  descuento: number;
  /** Who the store gave something to the last time. */
  entidad: string;
  /** What Alba understood. */
  inicial?: Partial<Respuesta>;
  onBack: () => void;
  onProducto?: () => void;
  onSave: (r: Respuesta) => void;
};

/** One lot: how many are left and what is done with them, whether somebody asked today or not. */
export default function Tarea({ lote, descuento: usual, entidad: ultimaEntidad, inicial = {}, onBack, onProducto, onSave }: Props) {
  const { ultima } = lote;
  const pasado = lote.dias < 0;
  const [cuantas, setCuantas] = useState<number | null>(inicial.cuantas ?? null);
  const [en, setEn] = useState<Medida>(inicial.en ?? medidaInicial(lote.uds_caja, ultima?.en));
  const [que, setQue] = useState<Que>(pasado ? 'tirar' : inicial.que ?? 'rebajar');
  const [descuento, setDescuento] = useState(inicial.descuento ?? ultima?.descuento ?? usual);
  const [entidad, setEntidad] = useState(ultimaEntidad);
  const descuentos = [...new Set([20, 30, 50, usual, descuento])].sort((a, b) => a - b).slice(0, 5);
  const ninguna = () => onSave({ cuantas: 0, en, que: 'nada', descuento: null, entidad: '' });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={lote.nombre} sub={diasTexto(lote.dias)} />
      <Body>
        {pasado && (
          <Aviso tono="alerta" titulo="Hay que retirarlo de la venta">
            Si la fecha es de caducidad, solo se puede tirar. Dejarlo o donarlo, solo si es de consumo preferente.
          </Aviso>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <Dato label="Fecha">{cadTexto(lote.caducidad)}</Dato>
          <Dato label="Lote">{lote.lote || '–'}</Dato>
          <Dato label={lote.linea_id ? 'Entraron' : 'Había'}>{lote.cuantas > 0 ? medida(lote.cuantas, lote.en) : '–'}</Dato>
        </div>
        {ultima && (
          <Aviso titulo={`${diaTexto(ultima.hecha_at!)[0].toUpperCase()}${diaTexto(ultima.hecha_at!).slice(1)} ${ultimaTexto(lote)}`}>
            {ultima.accion === 'rebajar' && 'Di cuántas quedan ahora y sabremos si rebajarlo ha funcionado.'}
          </Aviso>
        )}
        <Cuantas label="¿Cuántas quedan?" value={cuantas} en={en} uds_caja={lote.uds_caja} onChange={setCuantas} onMedida={setEn} />
        {cuantas === null && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
            <LinkButton onClick={ninguna}>Ya no queda ninguna</LinkButton>
            {onProducto && <LinkButton onClick={onProducto}>Ver el producto</LinkButton>}
          </div>
        )}
        {!!cuantas && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Qué hacemos con {cuantas === 1 ? (en === 'uds' ? 'esa unidad' : 'esa caja') : `las ${medida(cuantas, en)}`}?</SectionTitle>
            <Segmented label="Qué hacer" value={que} onChange={setQue} options={QUE_OPCIONES(pasado ? ['tirar', 'donar', 'nada'] : ['rebajar', 'donar', 'tirar', 'nada'])} />
            {que === 'rebajar' && (
              <Segmented label="Cuánto se rebaja" value={String(descuento)} onChange={(v) => setDescuento(Number(v))} options={descuentos.map((d) => ({ value: String(d), label: `−${d} %` }))} />
            )}
            {que === 'donar' && <Campo label="¿A quién se dona?" value={entidad} onChange={(t) => setEntidad(t.slice(0, 80))} />}
          </div>
        )}
      </Body>
      <Footer>
        {lote.tarea && (
          <Button onClick={() => onSave({ cuantas: null, en, que: 'nada', descuento: null, entidad: '' })} variant="secondary">
            Saltar
          </Button>
        )}
        <Button onClick={() => (cuantas ? onSave({ cuantas, en, que, descuento: que === 'rebajar' ? descuento : null, entidad: que === 'donar' ? entidad.trim() : '' }) : ninguna())} disabled={cuantas === null} style={{ flex: 1 }}>
          Guardar
        </Button>
      </Footer>
    </div>
  );
}
