import { useState } from 'react';
import { cantidad, COMO_ABONA, conEnlace, detalleLinea, euros, MARCA_ENLACE, reclamadas, redactarAviso } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCheck } from '../components/icons';
import { Aviso, Body, Button, Campo, CampoLargo, Cifras, Estado, Footer, Foto, ListRow, SectionTitle } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { cajasN, diasEsperando, diaTexto, haRespondido, RECORDAR_DIAS, sinConfirmar } from '../datos/logica';
import type { Caso, EstadoCaso, Tono } from '../datos/tipos';

export const ESTADO_CASO: Record<EstadoCaso, [string, Tono]> = {
  por_redactar: ['Redactando', 'apagado'],
  por_aprobar: ['Por enviar', 'alerta'],
  enviada: ['Enviada', 'neutro'],
  prometida: ['Abono prometido', 'neutro'],
  rechazada: ['Rechazada', 'alerta'],
  cobrada: ['Cobrada', 'activo'],
  descartada: ['Descartada', 'apagado'],
};
/** As in the table, unless the supplier has said something from the link. */
export const estadoCaso = (c: Caso): [string, Tono] => (haRespondido(c) ? ['Ha respondido', 'activo'] : c.estado === 'enviada' && c.insistida_at ? ['Insistida', 'neutro'] : ESTADO_CASO[c.estado]);

type Props = {
  caso: Caso;
  onBack: () => void;
  onHecho: (texto: string) => void;
  /** Where a difference nobody has confirmed gets settled. */
  onConfirmar: (linea: string) => void;
  onRecepcion: () => void;
};

export default function Reclamacion({ caso, onBack, onHecho, onConfirmar, onRecepcion }: Props) {
  const fuente = useFuente();
  const [asunto, setAsunto] = useState(caso.asunto);
  const [cuerpo, setCuerpo] = useState(() => conEnlace(caso.cuerpo));
  const [correo, setCorreo] = useState(caso.correo);
  const [abono, setAbono] = useState(caso.estado === 'prometida' ? caso.respuesta?.ref ?? '' : '');
  const [enlace, setEnlace] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [preparado, setPreparado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const respondida = haRespondido(caso);
  const espera = diasEsperando(caso);
  const aceptan = caso.lineas.some((l) => l.aceptada);
  const conPrecio = caso.lineas.some((l) => l.importe !== null);
  const porAprobar = caso.estado === 'por_aprobar';
  const dudas = porAprobar || caso.estado === 'por_redactar' ? sinConfirmar(fuente.datos, caso) : [];

  const mover = async (a: EstadoCaso, texto: string, extra?: Parameters<typeof fuente.moverCaso>[2]) => {
    setError(null);
    try {
      await fuente.moverCaso(caso, a, extra);
      onHecho(texto);
    } catch (e) {
      setError(porQue(e, 'No se ha podido guardar. Comprueba la conexión.'));
    }
  };
  const porQue = (e: unknown, si_no: string) => {
    const motivo = e instanceof Error ? e.message : '';
    return motivo.includes('confirmar') ? 'Falta confirmar las diferencias en Revisar.' : motivo.includes('ha cambiado') ? 'El proveedor acaba de cambiar su respuesta. Vuelve a abrir la reclamación.' : si_no;
  };
  /** The same link while the screen is open: every one that is made works. */
  const conDireccion = async (texto: string) => {
    if (!texto.includes(MARCA_ENLACE)) return texto;
    const url = enlace ?? (await fuente.enlaceRespuesta(caso));
    setEnlace(url);
    return texto.replaceAll(MARCA_ENLACE, url);
  };
  const escribir = (sobre: string, texto: string) => {
    // The addresses of the demo do not exist.
    if (!fuente.demo) window.location.href = `mailto:${encodeURIComponent(correo.trim())}?subject=${encodeURIComponent(sobre)}&body=${encodeURIComponent(texto)}`;
  };

  /** The agent writes; a person sends it from their own mail. */
  const abrirCorreo = async () => {
    setError(null);
    let texto: string;
    try {
      if (caso.proveedor_id && correo.trim() !== caso.correo) await fuente.guardarProveedor({ id: caso.proveedor_id, correo: correo.trim() });
      texto = await conDireccion(cuerpo);
    } catch (e) {
      setError(porQue(e, 'No se ha podido preparar el correo. Comprueba la conexión.'));
      return;
    }
    setPreparado(true);
    escribir(asunto, texto);
  };

  /** Another mail about a claim already sent, with its own link. */
  const avisar = async (tipo: 'recordar' | 'insistir') => {
    setError(null);
    setOcupado(true);
    try {
      const texto = await conDireccion(redactarAviso(tipo, { numero: caso.numero, cadena: fuente.usuario.cadena, importe: caso.importe, ofrecido: caso.respuesta?.importe ?? null }));
      if (tipo === 'insistir') await fuente.resolverRespuesta(caso, false);
      onHecho(tipo === 'insistir' ? 'Pueden volver a responder: envía el correo' : 'Recordatorio preparado: envía el correo');
      escribir(`${tipo === 'insistir' ? 'Revisad la respuesta' : 'Recordatorio'}: ${caso.asunto}`, texto);
    } catch (e) {
      setError(porQue(e, 'No se ha podido preparar el correo. Comprueba la conexión.'));
    } finally {
      setOcupado(false);
    }
  };
  const hacer = async (fn: () => Promise<void>, texto: string) => {
    setError(null);
    setOcupado(true);
    try {
      await fn();
      onHecho(texto);
    } catch (e) {
      setError(porQue(e, 'No se ha podido guardar. Comprueba la conexión.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={caso.proveedor} sub={`${caso.tienda} · ${caso.numero || 'sin número'}`} />
      <Body>
        <Cifras
          items={[
            { label: respondida ? 'Reclamado' : estadoCaso(caso)[0], value: euros(caso.importe) },
            ...(respondida ? [{ label: 'Aceptan', value: euros(caso.respuesta!.importe) }] : []),
            ...(porAprobar || caso.estado === 'por_redactar' ? [{ label: 'Enviar antes del', value: diaTexto(caso.plazo) }] : []),
          ]}
        />
        {dudas.length > 0 && (
          <Aviso
            tono="alerta"
            titulo={dudas.length === 1 ? 'Falta confirmar una diferencia' : `Faltan por confirmar ${dudas.length} diferencias`}
            accion={
              <Button onClick={() => onConfirmar(dudas[0].linea_id)} style={{ height: 44, padding: '0 14px', fontSize: 14, flexShrink: 0 }}>
                Revisar
              </Button>
            }
          >
            {dudas.map((d) => d.nombre).join(', ')}. No se puede enviar hasta entonces.
          </Aviso>
        )}
        {caso.sin_precio > 0 && (
          <Aviso titulo={caso.sin_precio === 1 ? 'Una línea no trae precio en el albarán' : `${caso.sin_precio} líneas no traen precio en el albarán`}>
            El importe no las incluye. Añádelo al texto si lo sabes.
          </Aviso>
        )}
        {error && <Aviso tono="alerta" titulo={error} />}
        {respondida && <Respuesta caso={caso} />}
        {espera !== null && (
          <Aviso
            tono={espera >= RECORDAR_DIAS ? 'alerta' : undefined}
            titulo={espera === 0 ? 'Esperando su respuesta' : `${espera === 1 ? '1 día' : `${espera} días`} sin responder`}
            accion={
              espera >= RECORDAR_DIAS && (
                <Button onClick={() => void avisar('recordar')} disabled={ocupado} style={{ height: 44, padding: '0 14px', fontSize: 14, flexShrink: 0 }}>
                  Recordar
                </Button>
              )
            }
          >
            {caso.insistida_at ? (conPrecio ? `Les has pedido que lo revisen: aceptaban ${euros(caso.respuesta?.importe ?? 0)}.` : 'Les has pedido que lo revisen.') : 'Cuando respondan desde el enlace del correo, lo verás aquí.'}
          </Aviso>
        )}
        {caso.reclamado !== null && caso.reclamado !== caso.importe && <Aviso titulo={`Se reclamaron ${euros(caso.reclamado)}`}>Aceptaste la parte que reconoce el proveedor.</Aviso>}
        <div>
          <SectionTitle>Qué se reclama</SectionTitle>
          {caso.lineas.map((l) => (
            <ListRow key={l.linea_id} title={l.nombre} sub={detalleLinea(l)} right={<Estado tono="neutro">{l.importe === null ? 'Sin precio' : euros(l.importe)}</Estado>} />
          ))}
          <ListRow onClick={onRecepcion} title="Ver la recepción" last />
        </div>
        {caso.fotos.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {caso.fotos.map((f) => (
              <Foto key={f.id} foto={f} alt="Foto de la reclamación" size={104} />
            ))}
          </div>
        )}
        {caso.estado === 'por_redactar' ? (
          <Aviso titulo="El agente está redactando la reclamación">Estará lista en unos minutos.</Aviso>
        ) : porAprobar ? (
          <>
            <Campo label="Correo del proveedor" type="email" inputMode="email" value={correo} onChange={setCorreo} />
            <Campo label="Asunto" value={asunto} onChange={setAsunto} />
            <CampoLargo label="Mensaje" value={cuerpo} onChange={setCuerpo} />
            {cuerpo.includes(MARCA_ENLACE) && (
              <div style={{ font: '400 14px/1.45 var(--font-sans)', color: 'var(--muted-foreground)' }}>Al abrir el correo, «{MARCA_ENLACE}» se cambia por la dirección donde el proveedor ve las fotos y responde.</div>
            )}
            <Button onClick={() => void mover('descartada', 'Reclamación descartada')} variant="dangerOutline">
              No reclamar
            </Button>
          </>
        ) : (
          caso.cuerpo && <CampoLargo label="Mensaje" value={caso.cuerpo} />
        )}
        {((caso.estado === 'enviada' && !respondida) || caso.estado === 'prometida') && <Campo label="Factura donde aparece el abono" value={abono} onChange={setAbono} />}
        {caso.estado === 'enviada' && (
          <Button onClick={() => void hacer(() => fuente.anularEnlaces(caso), 'Los enlaces enviados ya no funcionan')} disabled={ocupado} variant="secondary">
            Anular los enlaces enviados
          </Button>
        )}
        {caso.abono && <Aviso titulo={`Abonado en ${caso.abono}`} />}
      </Body>
      {porAprobar && (
        <Footer>
          <Button onClick={() => void abrirCorreo()} disabled={dudas.length > 0} variant={preparado ? 'secondary' : 'primary'} style={{ flex: 1 }}>
            {preparado ? 'Abrir otra vez' : 'Aprobar y abrir correo'}
          </Button>
          {preparado && (
            <Button
              onClick={() => void mover('enviada', 'Reclamación enviada', { texto_asunto: asunto, texto_cuerpo: cuerpo })}
              icon={<IconCheck size={22} />}
              style={{ flex: 1 }}
            >
              Ya la he enviado
            </Button>
          )}
        </Footer>
      )}
      {respondida && (
        <Footer>
          {!aceptan && (
            <Button onClick={() => void mover('descartada', 'Reclamación descartada')} disabled={ocupado} variant="secondary" style={{ flex: 1 }}>
              Dejarlo
            </Button>
          )}
          <Button onClick={() => void avisar('insistir')} disabled={ocupado} variant={aceptan ? 'secondary' : 'primary'} style={{ flex: 1 }}>
            Insistir
          </Button>
          {aceptan && (
            <Button
              onClick={() => void hacer(() => fuente.resolverRespuesta(caso, true), 'Aceptado: aún no cuenta como cobrado')}
              disabled={ocupado}
              icon={<IconCheck size={22} />}
              style={{ flex: 1 }}
            >
              {conPrecio ? `Aceptar ${euros(caso.respuesta!.importe)}` : 'Aceptar'}
            </Button>
          )}
        </Footer>
      )}
      {((caso.estado === 'enviada' && !respondida) || caso.estado === 'prometida') && (
        <Footer>
          <Button onClick={() => void mover('rechazada', 'Marcada como rechazada')} variant="dangerOutline" style={{ padding: '0 12px' }}>
            Rechazan
          </Button>
          {caso.estado === 'enviada' && (
            <Button onClick={() => void mover('prometida', 'Abono prometido: aún no cuenta como cobrado')} variant="secondary" style={{ padding: '0 12px' }}>
              Lo prometen
            </Button>
          )}
          <Button onClick={() => void mover('cobrada', 'Abono cobrado', { ref_abono: abono })} disabled={!abono.trim()} style={{ flex: 1, padding: '0 12px' }}>
            Abono visto
          </Button>
        </Footer>
      )}
      {caso.estado === 'rechazada' && (
        <Footer>
          <Button onClick={() => void mover('descartada', 'Reclamación descartada')} variant="secondary">
            Dejarlo
          </Button>
          <Button onClick={() => void mover('por_aprobar', 'Lista para revisar y reenviar')} style={{ flex: 1 }}>
            Volver a reclamar
          </Button>
        </Footer>
      )}
    </div>
  );
}

/** What the supplier says about each line, and how they mean to pay it. */
function Respuesta({ caso }: { caso: Caso }) {
  const r = caso.respuesta!;
  return (
    <div>
      <SectionTitle>Su respuesta</SectionTitle>
      {caso.lineas.map((l) => {
        const n = l.aceptada ?? 0;
        const todas = reclamadas(l);
        return (
          <ListRow
            key={l.linea_id}
            title={l.nombre}
            sub={l.motivo ? `«${l.motivo}»` : cajasN(todas)}
            right={<Estado tono={n === todas ? 'activo' : 'alerta'}>{n === 0 ? 'No la aceptan' : n === todas ? 'La aceptan' : `Aceptan ${cantidad(n)} de ${cantidad(todas)}`}</Estado>}
          />
        );
      })}
      <ListRow title={r.de} sub={[diaTexto(r.at!), r.como && `lo abonan en ${COMO_ABONA[r.como]}${r.ref ? `, ${r.ref}` : ''}`].filter(Boolean).join(' · ')} last />
      {r.fotos.length > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 10 }}>
          {r.fotos.map((f) => (
            <Foto key={f.id} foto={f} alt="Foto del proveedor" size={104} />
          ))}
        </div>
      )}
    </div>
  );
}
