import { useState } from 'react';
import { detalleLinea, euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCheck } from '../components/icons';
import { Aviso, Body, Button, Campo, CampoLargo, Cifras, Estado, Footer, Foto, ListRow, SectionTitle } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { diaTexto, sinConfirmar } from '../datos/logica';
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
const ENLACE_DIAS = 30;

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
  const [cuerpo, setCuerpo] = useState(caso.cuerpo);
  const [correo, setCorreo] = useState(caso.correo);
  const [abono, setAbono] = useState('');
  const [preparado, setPreparado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const porAprobar = caso.estado === 'por_aprobar';
  const dudas = porAprobar || caso.estado === 'por_redactar' ? sinConfirmar(fuente.datos, caso) : [];

  const mover = async (a: EstadoCaso, texto: string, extra?: Parameters<typeof fuente.moverCaso>[2]) => {
    setError(null);
    try {
      await fuente.moverCaso(caso, a, extra);
      onHecho(texto);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : '';
      setError(motivo.includes('confirmar') ? 'Falta confirmar las diferencias en Revisar.' : 'No se ha podido guardar. Comprueba la conexión.');
    }
  };

  /** The agent writes; a person sends it from their own mail. */
  const abrirCorreo = async () => {
    setError(null);
    let texto = cuerpo;
    try {
      if (caso.proveedor_id && correo.trim() !== caso.correo) await fuente.guardarCorreo(caso.proveedor_id, correo.trim());
      if (caso.fotos.length && !fuente.demo && !cuerpo.includes('/storage/v1/object/sign/')) {
        const urls = await fuente.enlaces(caso.fotos, ENLACE_DIAS);
        texto = `${cuerpo}\n\nFotos (enlaces válidos ${ENLACE_DIAS} días):\n${urls.join('\n')}`;
        setCuerpo(texto);
      }
    } catch {
      setError('No se ha podido preparar el correo. Comprueba la conexión.');
      return;
    }
    setPreparado(true);
    // The addresses of the demo do not exist.
    if (!fuente.demo)
      window.location.href = `mailto:${encodeURIComponent(correo.trim())}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={caso.proveedor} sub={`${caso.tienda} · ${caso.numero || 'sin número'}`} />
      <Body>
        <Cifras
          items={[
            { label: ESTADO_CASO[caso.estado][0], value: euros(caso.importe) },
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
            <Button onClick={() => void mover('descartada', 'Reclamación descartada')} variant="dangerOutline">
              No reclamar
            </Button>
          </>
        ) : (
          caso.cuerpo && <CampoLargo label="Mensaje" value={caso.cuerpo} />
        )}
        {(caso.estado === 'enviada' || caso.estado === 'prometida') && <Campo label="Factura donde aparece el abono" value={abono} onChange={setAbono} />}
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
      {(caso.estado === 'enviada' || caso.estado === 'prometida') && (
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
