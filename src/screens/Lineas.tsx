import { useState } from 'react';
import UI from '../ds';
import Camera from './Camera';
import { ControlesEntrega } from './Controles';
import Header from '../components/Header';
import { IconCheck, IconFlag, IconRotura, IconWarning } from '../components/icons';
import { IconAlba } from '../components/Marca';
import { Aviso, Body, Button, Estado, Footer, Foto, IconButton, LinkButton, ListRow, SectionTitle } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { MAX_PAGINAS } from '../datos/lectura';
import { cadTexto, conIncidencia, estadoLinea } from '../datos/logica';
import type { Entrega, Linea } from '../datos/tipos';
import { cantidad, descuadre, euros, faltaLote } from '../../supabase/functions/_shared/reglas';

type Props = {
  entrega: Entrega;
  onBack: () => void;
  onToggleFlag: () => void;
  onLinea: (id: string) => void;
  onNueva: () => void;
  onDatos: () => void;
  onAceptar: (ids: string[]) => void;
  onRotura: () => void;
  onControl: (control: string) => void;
  onRegistro: (id: string) => void;
  onDescartar: () => void;
  onClose: () => void;
};

const PIDE = { contar: 'Contar', caducidad: 'Foto de la etiqueta', foto: 'Foto del estado' };

/** "24 cajas 4 kg", or "24 × 5 kg" when the format does not name the box. */
const formato = (n: number, unidad: string) => `${cantidad(n)} ${/caja/i.test(unidad) ? (n === 1 ? unidad.replace(/cajas/i, 'caja') : unidad.replace(/caja(?!s)/i, 'cajas')) : `${n === 1 ? 'caja' : 'cajas'}${unidad ? ` · ${unidad}` : ''}`}`;

function Marca({ linea, index }: { linea: Linea; index: number }) {
  const hecha = linea.contado !== null;
  const mal = conIncidencia(linea);
  return (
    <span
      style={{
        width: 28,
        flexShrink: 0,
        display: 'flex',
        justifyContent: 'center',
        font: '500 15px/1 var(--font-mono)',
        color: !hecha ? 'var(--muted-foreground)' : mal ? 'var(--destructive)' : 'var(--primary)',
      }}
    >
      {!hecha ? index + 1 : mal ? <IconWarning size={22} /> : <IconCheck size={22} strokeWidth={2.25} />}
    </span>
  );
}

export default function Lineas({ entrega, onBack, onToggleFlag, onLinea, onNueva, onDatos, onAceptar, onRotura, onControl, onRegistro, onDescartar, onClose }: Props) {
  const fuente = useFuente();
  const [camara, setCamara] = useState<'repetir' | 'sumar' | null>(null);
  const paginas = entrega.fotos.filter((f) => f.tipo === 'albaran');
  const leyendo = paginas.some((f) => f.lectura === 'pendiente');
  const perdida = entrega.estado === 'en_curso' && paginas.some((f) => f.lectura === 'ilegible');
  const mal = leyendo || perdida ? null : descuadre(entrega.lineas, entrega.impuestos ?? [], entrega.total ?? null);
  const [seguro, setSeguro] = useState(false);
  const { lineas } = entrega;
  const porLeer = entrega.estado === 'por_leer';
  const total = lineas.length;
  const pend = lineas.filter((l) => l.contado === null).length;
  const done = total - pend;
  const incidencias = lineas.filter(conIncidencia).length;
  const pedidas = lineas.filter((l) => l.peticion);
  const resto = lineas.filter((l) => !l.peticion);
  // The ones the agent does not ask about, which are only pointed out.
  const sinLote = lineas.filter((l) => faltaLote(l) && l.peticion?.tipo !== 'caducidad');
  const aceptables = resto.filter((l) => l.contado === null).map((l) => l.id);

  const fila = (l: Linea, last: boolean) => {
    const hecha = l.contado !== null;
    const e = estadoLinea(l);
    // A blind count is only blind if the expected figure is nowhere on screen.
    const oculta = !hecha && l.peticion?.tipo === 'contar';
    return (
      <ListRow
        key={l.id}
        onClick={() => onLinea(l.id)}
        chevron={false}
        lead={<Marca linea={l} index={lineas.indexOf(l)} />}
        title={l.nombre}
        sub={
          hecha
            ? `${cantidad(l.contado!)} de ${formato(l.esperado, l.unidad)}${l.caducidad ? ` · cad. ${cadTexto(l.caducidad)}` : ''}`
            : l.peticion
              ? `${l.peticion.motivo}${oculta ? '' : ` · ${formato(l.esperado, l.unidad)}`}`
              : `${formato(l.esperado, l.unidad)} previstas`
        }
        right={hecha || l.danado > 0 ? <Estado tono={e.tono}>{e.texto}</Estado> : l.peticion && <Estado tono="activo">{PIDE[l.peticion.tipo]}</Estado>}
        action={
          !hecha &&
          !l.peticion && (
            <IconButton
              onClick={() => onAceptar([l.id])}
              label={`Aceptar ${l.nombre}`}
              color="var(--primary)"
              className="press"
              style={{ border: '1px solid var(--border)', background: 'var(--card)' }}
            >
              <IconCheck size={22} strokeWidth={2.25} />
            </IconButton>
          )
        }
        last={last}
      />
    );
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={entrega.proveedor || (porLeer ? 'Recepción nueva' : 'Proveedor sin nombre')}
        sub={[entrega.numero, entrega.fecha, entrega.palets !== null && `${entrega.palets} ${entrega.palets === 1 ? 'palet' : 'palets'}`].filter(Boolean).join(' · ')}
        right={
          <IconButton
            onClick={onToggleFlag}
            label="Marcar para el responsable"
            pressed={entrega.marcada}
            color={entrega.marcada ? 'var(--destructive)' : 'var(--muted-foreground)'}
          >
            <IconFlag />
          </IconButton>
        }
      />

      {entrega.error && (
        <div style={{ margin: '6px 16px 0' }}>
          <Aviso tono="alerta" titulo="El servidor no ha aceptado esta recepción">
            Sigue guardada en este móvil. {entrega.error}
          </Aviso>
        </div>
      )}

      {total > 0 && (
        <div style={{ padding: '14px 16px 6px', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', font: '600 15px/1.2 var(--font-sans)' }}>
            <div style={{ color: 'var(--foreground)' }}>
              {done} de {total} líneas
            </div>
            {incidencias > 0 && (
              <div style={{ fontSize: 13, color: 'var(--destructive)' }}>
                {incidencias === 1 ? '1 incidencia' : `${incidencias} incidencias`}
              </div>
            )}
          </div>
          <UI.Progress value={Math.round((done / total) * 100)} />
        </div>
      )}

      <Body gap={14}>
        {porLeer && (
          <>
            {entrega.ilegible ? (
              <Aviso tono="alerta" titulo="No se ha podido leer el albarán">
                La foto está guardada. Repítela con más luz o apunta las líneas a mano.
              </Aviso>
            ) : (
              <Aviso titulo={fuente.cola.online ? 'Leyendo el albarán…' : 'Sin conexión: se leerá al recuperarla'} accion={fuente.cola.online && <UI.Spinner />}>
                La foto ya está guardada. Puedes seguir con otra cosa.
              </Aviso>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {paginas.filter((f) => f.lectura !== null).map((f, _, todas) => (
                <Foto key={f.id} foto={f} alt="Albarán" size={todas.length > 1 ? 150 : 220} />
              ))}
            </div>
          </>
        )}
        {!porLeer && leyendo && (
          <Aviso titulo={fuente.cola.online ? 'Leyendo la otra página…' : 'Falta por leer una página'} accion={fuente.cola.online && <UI.Spinner />}>
            {fuente.cola.online ? 'Sus líneas saldrán al final.' : 'Se leerá al recuperar la conexión. Si cierras antes, sus líneas no entran.'}
          </Aviso>
        )}
        {perdida && (
          <Aviso tono="alerta" titulo="Una página no se ha podido leer" accion={<LinkButton onClick={() => setCamara('repetir')}>Repetirla</LinkButton>}>
            La foto está guardada. También puedes añadir sus líneas a mano.
          </Aviso>
        )}
        {mal && (
          <Aviso titulo={`Las líneas suman ${euros(mal.suman)} y el albarán dice ${euros(mal.dice)}`} accion={<LinkButton onClick={onDatos}>Verlo</LinkButton>}>
            ¿Falta una página?
          </Aviso>
        )}
        <ControlesEntrega entrega={entrega} onAnotar={onControl} onRegistro={onRegistro} />
        {pedidas.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconAlba />
              <SectionTitle>Alba te pide</SectionTitle>
            </div>
            {pedidas.map((l, i) => fila(l, i === pedidas.length - 1))}
          </div>
        )}
        {sinLote.length > 0 && (
          <Aviso titulo={`${sinLote.length === 1 ? '1 producto' : `${sinLote.length} productos`} de origen animal sin lote`} accion={<LinkButton onClick={() => onLinea(sinLote[0].id)}>Ponerlo</LinkButton>}>
            {sinLote.slice(0, 3).map((l) => l.nombre).join(', ')}{sinLote.length > 3 && ` y ${sinLote.length - 3} más`}. Con una foto de la etiqueta sabrás qué retirar si hay una alerta.
          </Aviso>
        )}
        {resto.length > 0 && (
          <div>
            <SectionTitle right={aceptables.length > 1 && <LinkButton onClick={() => onAceptar(aceptables)}>Aceptar las {aceptables.length}</LinkButton>}>
              {pedidas.length ? 'El resto' : 'Líneas'}
            </SectionTitle>
            {resto.map((l, i) => fila(l, i === resto.length - 1))}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
          <LinkButton onClick={onNueva}>Añadir una línea</LinkButton>
          {!entrega.ilegible && paginas.length < MAX_PAGINAS && <LinkButton onClick={() => setCamara('sumar')}>Añadir una página</LinkButton>}
          {!porLeer && <LinkButton onClick={onDatos}>Corregir el albarán</LinkButton>}
          <LinkButton onClick={() => (seguro ? onDescartar() : setSeguro(true))}>{seguro ? '¿Seguro? Descartar' : 'Descartar'}</LinkButton>
        </div>
      </Body>

      <Footer>
        {porLeer ? (
          <Button onClick={() => setCamara('repetir')} variant={entrega.ilegible ? 'primary' : 'secondary'} style={{ flex: 1 }}>
            Repetir foto
          </Button>
        ) : (
          <>
            <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />}>
              Rotura
            </Button>
            <Button onClick={onClose} disabled={!total} variant={pend === 0 ? 'primary' : 'secondary'} style={{ flex: 1, padding: '0 8px' }}>
              {pend === 0 ? 'Cerrar recepción' : `Cerrar con ${pend} sin comprobar`}
            </Button>
          </>
        )}
      </Footer>
      {camara && (
        <Camera
          mode="albaran"
          title="Albarán"
          subtitle={camara === 'sumar' ? 'Otra página' : 'Repetir la foto'}
          onBack={() => setCamara(null)}
          onShoot={(b) => {
            setCamara(null);
            if (b) void fuente.leerPaginas(entrega.id, [b], camara === 'sumar');
          }}
          onPaginas={(bs) => {
            setCamara(null);
            void fuente.leerPaginas(entrega.id, bs, camara === 'sumar');
          }}
        />
      )}
    </div>
  );
}
