import { useCallback, useEffect, useState } from 'react';
import { detalleLinea, euros, type LineaCaso } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCheck, IconCuenta, IconFlag, IconRecepciones } from '../components/icons';
import { Body, Button, Cifras, Estado, Footer, IconButton, ListRow, SectionTitle, Segmented } from '../components/ui';
import type { Tono } from '../data/fixtures';
import type { FotoRef } from './almacen';
import { Aviso, Campo, CampoLargo, FotoGuardada, SUAVE } from './piezas';
import { db, type Perfil } from './supabase';

type EstadoCaso = 'por_redactar' | 'por_aprobar' | 'enviada' | 'prometida' | 'rechazada' | 'cobrada' | 'descartada';

type Caso = {
  id: string;
  estado: EstadoCaso;
  importe: number;
  sin_precio: number;
  plazo: string;
  asunto: string;
  cuerpo: string;
  abono: string;
  entrega_id: string;
  entregas: { proveedor: string; numero: string };
  tiendas: { nombre: string };
  proveedores: { id: string; email: string | null } | null;
};

type Subida = { id: string; nombre: string; antes: number; ahora: number; entregas: { proveedor: string } };

const TEXTO: Record<EstadoCaso, [string, Tono]> = {
  por_redactar: ['Redactando', 'apagado'],
  por_aprobar: ['Por aprobar', 'alerta'],
  enviada: ['Enviada', 'neutro'],
  prometida: ['Abono prometido', 'neutro'],
  rechazada: ['Rechazada', 'alerta'],
  cobrada: ['Cobrada', 'activo'],
  descartada: ['Descartada', 'apagado'],
};
const ABIERTOS: EstadoCaso[] = ['por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada'];
const ENLACE_DIAS = 30;

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const suma = (cs: Caso[]) => euros(cs.reduce((t, c) => t + c.importe, 0));

export default function Oficina({ perfil, onCuenta, onAviso }: { perfil: Perfil; onCuenta: () => void; onAviso: (t: string) => void }) {
  const [casos, setCasos] = useState<Caso[] | null>(null);
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<'abiertos' | 'cerrados'>('abiertos');
  const [abierto, setAbierto] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [c, s] = await Promise.all([
      db
        .from('casos')
        .select('*, entregas(proveedor, numero), tiendas(nombre), proveedores(id, email)')
        .order('plazo')
        .limit(200),
      db.from('subidas_precio').select('id, nombre, antes, ahora, entregas!inner(proveedor, cerrada_at)').order('entregas(cerrada_at)', { ascending: false }).limit(20),
    ]);
    setError(!!c.error || !!s.error);
    if (c.data) setCasos(c.data as unknown as Caso[]);
    if (s.data) setSubidas(s.data as unknown as Subida[]);
  }, []);

  useEffect(() => {
    void cargar();
    const id = window.setInterval(() => void cargar(), 30_000);
    return () => window.clearInterval(id);
  }, [cargar]);

  const caso = casos?.find((c) => c.id === abierto);
  if (caso) {
    return (
      <Detalle
        key={caso.id + caso.estado}
        caso={caso}
        onBack={() => setAbierto(null)}
        onCambio={async (t) => {
          await cargar();
          onAviso(t);
        }}
      />
    );
  }

  const abiertos = (casos ?? []).filter((c) => ABIERTOS.includes(c.estado));
  const cobrados = (casos ?? []).filter((c) => c.estado === 'cobrada');
  const lista = tab === 'abiertos' ? abiertos : (casos ?? []).filter((c) => !ABIERTOS.includes(c.estado));

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        title="Casos"
        sub={`${perfil.nombre} · ${perfil.cadena}`}
        right={
          <IconButton onClick={onCuenta} label="Tu cuenta">
            <IconCuenta />
          </IconButton>
        }
      />
      <Body>
        {error && <Aviso tono="alerta" titulo="No se han podido cargar los datos">Comprueba la conexión. Se vuelve a intentar solo.</Aviso>}
        {casos && (
          <Cifras
            items={[
              { label: 'Por cobrar', value: suma(abiertos) },
              { label: 'Cobrado', value: suma(cobrados) },
            ]}
          />
        )}
        <Segmented
          label="Casos"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'abiertos', label: 'Abiertos', count: abiertos.length, icon: <IconFlag size={20} /> },
            { value: 'cerrados', label: 'Cerrados', icon: <IconRecepciones size={20} /> },
          ]}
        />
        <div>
          {lista.map((c, i) => (
            <ListRow
              key={c.id}
              onClick={() => setAbierto(c.id)}
              title={c.entregas.proveedor}
              sub={`${c.tiendas.nombre} · ${c.entregas.numero || 'sin número'}`}
              right={
                <Estado tono={TEXTO[c.estado][1]} meta={c.importe ? euros(c.importe) : 'sin importe'}>
                  {TEXTO[c.estado][0]}
                </Estado>
              }
              last={i === lista.length - 1}
            />
          ))}
          {casos && !lista.length && <div style={{ ...SUAVE, padding: '12px 0' }}>{tab === 'abiertos' ? 'No hay reclamaciones abiertas.' : 'Todavía no se ha cerrado ninguna.'}</div>}
        </div>
        {tab === 'abiertos' && subidas.length > 0 && (
          <div>
            <SectionTitle>Subidas de precio</SectionTitle>
            {subidas.map((s, i) => (
              <ListRow
                key={s.id}
                title={s.nombre}
                sub={`${s.entregas.proveedor} · de ${euros(s.antes)} a ${euros(s.ahora)} por caja`}
                right={<Estado tono="alerta">+{Math.round((s.ahora / s.antes - 1) * 100)} %</Estado>}
                last={i === subidas.length - 1}
              />
            ))}
          </div>
        )}
      </Body>
    </div>
  );
}

function Detalle({ caso, onBack, onCambio }: { caso: Caso; onBack: () => void; onCambio: (t: string) => Promise<void> }) {
  const [lineas, setLineas] = useState<(LineaCaso & { linea_id: string })[]>([]);
  const [fotos, setFotos] = useState<FotoRef[]>([]);
  const [asunto, setAsunto] = useState(caso.asunto);
  const [cuerpo, setCuerpo] = useState(caso.cuerpo);
  const [correo, setCorreo] = useState(caso.proveedores?.email ?? '');
  const [abono, setAbono] = useState('');
  const [preparado, setPreparado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const porAprobar = caso.estado === 'por_aprobar';

  useEffect(() => {
    void Promise.all([
      db.from('caso_lineas').select('*').eq('caso_id', caso.id),
      db.from('fotos').select('id, tipo, ruta, linea_id').eq('entrega_id', caso.entrega_id).neq('tipo', 'etiqueta'),
    ]).then(([l, f]) => {
      const ls = (l.data ?? []) as (LineaCaso & { linea_id: string })[];
      setLineas(ls);
      // Only the evidence of what is claimed, plus the note itself.
      setFotos(((f.data ?? []) as FotoRef[]).filter((x) => x.tipo === 'albaran' || ls.some((y) => y.linea_id === x.linea_id)));
    });
  }, [caso.id, caso.entrega_id]);

  const mover = async (a: EstadoCaso, texto: string, extra: Record<string, unknown> = {}) => {
    setError(null);
    const { error: e } = await db.rpc('mover_caso', { caso: caso.id, a, ...extra });
    if (e) setError('No se ha podido guardar. Inténtalo de nuevo.');
    else await onCambio(texto);
  };

  /** Phase 2 of the plan: the agent writes, a person sends from their own mail. */
  const abrirCorreo = async () => {
    setError(null);
    if (caso.proveedores && correo.trim() !== (caso.proveedores.email ?? ''))
      await db.rpc('correo_proveedor', { proveedor: caso.proveedores.id, correo });
    let texto = cuerpo;
    if (fotos.length && !cuerpo.includes('/storage/v1/object/sign/')) {
      const { data } = await db.storage.from('fotos').createSignedUrls(fotos.map((f) => f.ruta), ENLACE_DIAS * 86_400);
      const urls = (data ?? []).map((d) => d.signedUrl).filter(Boolean);
      if (urls.length < fotos.length) {
        setError('No se han podido preparar las fotos. Inténtalo de nuevo.');
        return;
      }
      texto = `${cuerpo}\n\nFotos (enlaces válidos ${ENLACE_DIAS} días):\n${urls.join('\n')}`;
      setCuerpo(texto);
    }
    setPreparado(true);
    window.location.href = `mailto:${encodeURIComponent(correo.trim())}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={caso.entregas.proveedor} sub={`${caso.tiendas.nombre} · ${caso.entregas.numero || 'sin número'}`} />
      <Body>
        <Cifras
          items={[
            { label: TEXTO[caso.estado][0], value: euros(caso.importe) },
            ...(porAprobar || caso.estado === 'por_redactar' ? [{ label: 'Enviar antes del', value: fecha(caso.plazo) }] : []),
          ]}
        />
        {caso.sin_precio > 0 && (
          <Aviso titulo={caso.sin_precio === 1 ? 'Una línea no trae precio en el albarán' : `${caso.sin_precio} líneas no traen precio en el albarán`}>
            El importe no las incluye. Añádelo al texto si lo sabes.
          </Aviso>
        )}
        {error && <Aviso tono="alerta" titulo={error} />}
        <div>
          <SectionTitle>Qué se reclama</SectionTitle>
          {lineas.map((l, i) => (
            <ListRow
              key={l.linea_id}
              title={l.nombre}
              sub={detalleLinea(l)}
              right={<Estado tono="neutro">{l.importe === null ? 'Sin precio' : euros(l.importe)}</Estado>}
              last={i === lineas.length - 1}
            />
          ))}
        </div>
        {fotos.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {fotos.map((f) => (
              <FotoGuardada key={f.id} foto={f} size={104} />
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
            <Button onClick={() => void mover('descartada', 'Caso descartado')} variant="dangerOutline">
              No reclamar
            </Button>
          </>
        ) : (
          <CampoLargo label="Mensaje enviado" value={cuerpo} readOnly />
        )}
        {(caso.estado === 'enviada' || caso.estado === 'prometida') && (
          <Campo label="Factura donde aparece el abono" value={abono} onChange={setAbono} />
        )}
        {caso.abono && <Aviso titulo={`Abonado en ${caso.abono}`} />}
      </Body>
      {porAprobar && (
        <Footer>
          <Button onClick={() => void abrirCorreo()} variant={preparado ? 'secondary' : 'primary'} style={{ flex: 1 }}>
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
          <Button onClick={() => void mover('descartada', 'Caso descartado')} variant="secondary">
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
