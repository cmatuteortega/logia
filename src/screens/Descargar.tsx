import { useState, type ReactNode } from 'react';
import { DESCARGA_DIAS, type Paquete } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconDescargar } from '../components/icons';
import { Aviso, Body, Button, Campo, Casilla, Desplegable, Footer, Nota, SectionTitle, Segmented } from '../components/ui';
import { finDeMes, masDias, mesesAntes } from '../datos/dias';
import { useFuente } from '../datos/fuente';
import { diaLargo, hoyIso } from '../datos/logica';
import type { Pedido } from '../datos/tipos';

type Plazo = 'pasado' | 'mes' | 'tres' | 'fechas';

const QUE: Record<Paquete, { label: string; titulo: string; lleva: ReactNode }> = {
  inspeccion: {
    label: 'Inspección',
    titulo: 'Un PDF para enseñar o enviar',
    lleva: 'Los controles de la tienda con lo que se anotó, lo que falló y qué se hizo, y lo que quedó sin anotar. Y de cada lote, quién lo trajo, con qué albarán y si se donó, se retiró o se rompió. Sin importes.',
  },
  gestoria: {
    label: 'Gestoría',
    titulo: 'Un Excel con los albaranes',
    lleva: 'Cada albarán con su proveedor, su NIF, la base y el IVA por tipos, y los abonos cobrados con su documento. Un albarán no es una factura: sirve para cuadrarlas.',
  },
  desperdicio: {
    label: 'Desperdicio',
    titulo: 'Un Excel con lo que no se vendió',
    lleva: 'Lo tirado, lo donado y a quién, lo rebajado y lo roto, mes a mes y uno a uno, a precio de coste. Los kilos salen cuando el albarán los traía.',
  },
};

const tramoDe = (p: Exclude<Plazo, 'fechas'>) => {
  const hoy = hoyIso();
  if (p === 'pasado') {
    const hasta = masDias(`${hoy.slice(0, 8)}01`, -1);
    return { desde: `${hasta.slice(0, 8)}01`, hasta: finDeMes(hasta.slice(0, 7)) };
  }
  return { hasta: hoy, desde: p === 'mes' ? `${hoy.slice(0, 8)}01` : mesesAntes(hoy, 3) };
};

type Props = { paquete?: Paquete; tienda: string | null; onBack: () => void; onHecho: (msg: string) => void };

/** Everything that may have to be handed over, as a file. It is asked to the server each time. */
export default function Descargar({ paquete: inicial = 'inspeccion', tienda: suya, onBack, onHecho }: Props) {
  const { datos, usuario, cola, demo, traerDescarga, bajarFoto } = useFuente();
  const [paquete, setPaquete] = useState<Paquete>(inicial);
  const [plazo, setPlazo] = useState<Plazo>('tres');
  const [tramo, setTramo] = useState(() => tramoDe('tres'));
  const tiendas = Object.entries(datos.tiendas).sort((a, b) => a[1].localeCompare(b[1]));
  const [tienda, setTienda] = useState<string | null>(suya ?? (tiendas.length === 1 ? tiendas[0][0] : null));
  const [texto, setTexto] = useState('');
  const [fotos, setFotos] = useState(false);
  const [paso, setPaso] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  const inspeccion = paquete === 'inspeccion';
  const buscando = inspeccion && !!texto.trim();
  const tope = DESCARGA_DIAS(paquete, buscando);
  const orden = !!tramo.desde && !!tramo.hasta && tramo.desde <= tramo.hasta;
  const largo = orden && masDias(tramo.desde, tope) <= tramo.hasta;
  const una = inspeccion && !tienda;
  const q = QUE[paquete];

  const descargar = async () => {
    setFallo(null);
    setPaso('Reuniendo los datos…');
    const p: Pedido = { paquete, ...tramo, tienda_id: tienda, texto: buscando ? texto.trim() : '' };
    try {
      const [d, { preparar, entregar, DemasiadasFotos, MAX_FOTOS }] = await Promise.all([traerDescarga(p), import('../archivos')]);
      setPaso('Preparando el archivo…');
      // A long one keeps the phone busy for some seconds: first let it say so.
      await new Promise((r) => window.setTimeout(r, 60));
      try {
        const archivo = await preparar(d, p, paquete === 'gestoria' && fotos ? bajarFoto : null, (n, total) => setPaso(`Trayendo fotos: ${n} de ${total}`));
        await entregar(archivo);
        onHecho(demo ? 'Descargado con datos de ejemplo' : 'Archivo preparado');
      } catch (e) {
        if (!(e instanceof DemasiadasFotos)) throw e;
        setFallo(`Son más de ${MAX_FOTOS} fotos. Elige menos días o una sola tienda.`);
      }
    } catch (e) {
      console.error('download', e);
      setFallo(cola.online ? 'No se ha podido preparar. Vuelve a intentarlo o elige menos días.' : 'Hace falta conexión: los datos están en el servidor.');
    }
    setPaso(null);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Descargar" sub={usuario.oficina ? 'Para una inspección, la gestoría o la ley de desperdicio' : 'Para una inspección'} />
      <Body>
        {usuario.oficina && <Segmented label="Qué descargar" value={paquete} onChange={setPaquete} options={(Object.keys(QUE) as Paquete[]).map((value) => ({ value, label: QUE[value].label }))} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <SectionTitle>{q.titulo}</SectionTitle>
          <Nota>{q.lleva}</Nota>
        </div>
        <Segmented
          label="Periodo"
          value={plazo}
          onChange={(v) => {
            setPlazo(v);
            if (v !== 'fechas') setTramo(tramoDe(v));
          }}
          options={[{ value: 'pasado', label: 'Mes pasado' }, { value: 'mes', label: 'Este mes' }, { value: 'tres', label: '3 meses' }, { value: 'fechas', label: 'Fechas' }]}
        />
        {plazo === 'fechas' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <Campo label="Desde" type="date" value={tramo.desde} onChange={(desde) => setTramo({ ...tramo, desde })} />
            <Campo label="Hasta" type="date" value={tramo.hasta} onChange={(hasta) => setTramo({ ...tramo, hasta })} />
          </div>
        ) : (
          <Nota>Del {diaLargo(tramo.desde)} al {diaLargo(tramo.hasta)}.</Nota>
        )}
        {usuario.oficina && tiendas.length > 1 && (
          <Desplegable
            label="Tienda"
            value={tienda ?? (inspeccion ? null : 'todas')}
            onChange={(t) => setTienda(t === 'todas' ? null : t)}
            options={[...(inspeccion ? [] : [{ value: 'todas', label: 'Todas las tiendas' }]), ...tiendas.map(([value, label]) => ({ value, label }))]}
          />
        )}
        {inspeccion && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Campo label="Solo de un lote, producto o proveedor (opcional)" value={texto} onChange={(t) => setTexto(t.slice(0, 80))} />
            <Nota>Si preguntan por algo concreto, escríbelo: sale solo de dónde vino y a dónde fue, y puedes pedir hasta un año.</Nota>
          </div>
        )}
        {paquete === 'gestoria' && !demo && <Casilla marcada={fotos} onCambiar={setFotos}>Con las fotos de los albaranes, todo en un ZIP</Casilla>}
        {!orden && <Aviso titulo="Elige una fecha de inicio y otra de fin, en ese orden" />}
        {largo && <Aviso titulo={`Como mucho, ${tope === 400 ? 'un año' : 'tres meses'} en cada descarga`}>Para más, descarga varias veces.</Aviso>}
        {!cola.online && <Aviso titulo="Sin cobertura">Los datos están en el servidor: hace falta conexión.</Aviso>}
        {fallo && <Aviso tono="alerta" titulo={fallo} />}
      </Body>
      <Footer>
        <Button onClick={() => void descargar()} disabled={!!paso || !orden || largo || una || !cola.online} icon={!paso && <IconDescargar size={20} />} style={{ flex: 1 }}>
          {paso ?? (una ? 'Elige una tienda' : 'Descargar')}
        </Button>
      </Footer>
    </div>
  );
}
