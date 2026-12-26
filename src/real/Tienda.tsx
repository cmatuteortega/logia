import { useState } from 'react';
import { cantidad } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCaducidades, IconCuenta, IconFoto, IconRecepcionar, IconRotura } from '../components/icons';
import { ActionRow, Body, Button, Estado, Footer, IconButton, ListRow, Marca, SectionTitle, Segmented } from '../components/ui';
import { encolar, nuevaFoto } from './acciones';
import type { Entrega, FotoRef } from './almacen';
import { Aviso, BotonVoz, Campo, Cantidad, Captura, FotoGuardada, SUAVE } from './piezas';
import { ErrorLectura, leer, type Perfil } from './supabase';

export type Tarea = { id: string; producto: string; motivo: string; dia: string };

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const esHoy = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

export function Hoy({
  perfil,
  entregas,
  tareas,
  estado,
  onRecibir,
  onApuntar,
  onEntrega,
  onTarea,
  onCuenta,
}: {
  perfil: Perfil;
  entregas: Entrega[];
  tareas: Tarea[];
  estado: string;
  onRecibir: () => void;
  onApuntar: () => void;
  onEntrega: (id: string) => void;
  onTarea: (t: Tarea) => void;
  onCuenta: () => void;
}) {
  const abiertas = entregas.filter((e) => e.estado !== 'cerrada' || e.error);
  const cerradas = entregas.filter((e) => e.estado === 'cerrada' && !e.error && esHoy(e.cerrada_at!));
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        title={perfil.tienda}
        sub={`${perfil.nombre} · ${estado}`}
        right={
          <IconButton onClick={onCuenta} label="Tu cuenta">
            <IconCuenta />
          </IconButton>
        }
      />
      <Body>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <ActionRow primary onClick={onRecibir} icon={<IconRecepcionar size={28} />} title="Recibir" desc="Foto del albarán" />
          <ActionRow onClick={onApuntar} icon={<IconRotura size={28} />} title="Apuntar" desc="Rotura, merma o aviso" />
        </div>
        <div>
          <SectionTitle>Lo siguiente</SectionTitle>
          {abiertas.map((e) => (
            <ListRow
              key={e.id}
              onClick={() => onEntrega(e.id)}
              lead={
                <Marca>
                  <IconRecepcionar />
                </Marca>
              }
              title={e.proveedor || 'Entrega sin leer'}
              sub={e.lineas.length ? `${e.lineas.filter((l) => l.contado !== null).length} de ${e.lineas.length} líneas` : 'Foto guardada'}
              right={
                <Estado tono={e.error || e.ilegible ? 'alerta' : 'activo'} meta={hora(e.iniciada_at)}>
                  {e.error ? 'No enviada' : e.ilegible ? 'No se lee' : e.estado === 'por_leer' ? 'Leyendo' : 'En curso'}
                </Estado>
              }
            />
          ))}
          {tareas.map((t) => (
            <ListRow
              key={t.id}
              onClick={() => onTarea(t)}
              lead={
                <Marca>
                  <IconCaducidades />
                </Marca>
              }
              title={t.producto}
              sub={t.motivo}
              right={<Estado tono="neutro">¿Cuántos quedan?</Estado>}
            />
          ))}
          {!abiertas.length && !tareas.length && <div style={{ ...SUAVE, padding: '12px 0' }}>Nada pendiente. Cuando llegue un camión, pulsa Recibir.</div>}
        </div>
        {cerradas.length > 0 && (
          <div>
            <SectionTitle>Recibido hoy</SectionTitle>
            {cerradas.map((e, i) => {
              const mal = e.lineas.filter((l) => l.contado !== null && (l.contado < l.esperado || l.danado > 0)).length;
              return (
                <ListRow
                  key={e.id}
                  onClick={() => onEntrega(e.id)}
                  title={e.proveedor}
                  sub={`${e.numero || 'Sin número'} · ${e.lineas.length === 1 ? '1 línea' : `${e.lineas.length} líneas`}`}
                  right={
                    <Estado tono={mal ? 'alerta' : 'apagado'} meta={hora(e.cerrada_at!)}>
                      {mal ? (mal === 1 ? '1 incidencia' : `${mal} incidencias`) : 'Correcta'}
                    </Estado>
                  }
                  last={i === cerradas.length - 1}
                />
              );
            })}
          </div>
        )}
      </Body>
    </div>
  );
}

type Tipo = 'rotura' | 'merma' | 'aviso';

export function Apuntar({ perfil, onBack, onListo }: { perfil: Perfil; onBack: () => void; onListo: () => void }) {
  const [d, setD] = useState({ tipo: 'rotura' as Tipo, producto: '', cantidad: null as number | null, unidad: '', motivo: '' });
  const [foto, setFoto] = useState<FotoRef | null>(null);
  const [camara, setCamara] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ titulo: string; texto?: string } | null>(null);

  const entender = async (entrada: { imagen?: Blob; audio?: Blob }) => {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await leer('apunte', entrada);
      // What the person already wrote wins over what the AI makes out.
      setD((x) => ({
        tipo: r.tipo,
        producto: x.producto || r.producto,
        cantidad: x.cantidad ?? r.cantidad,
        unidad: x.unidad || r.unidad,
        motivo: x.motivo || r.motivo,
      }));
      setAviso({ titulo: 'Comprueba que está bien', texto: 'Lo he rellenado con lo que me has enseñado o contado.' });
    } catch (e) {
      const sin = e instanceof ErrorLectura && e.fallo === 'sin_conexion';
      setAviso({ titulo: sin ? 'Sin conexión: rellénalo a mano' : 'No lo he entendido: rellénalo a mano', texto: entrada.imagen && 'La foto sí se ha guardado.' });
    }
    setOcupado(false);
  };

  if (camara) {
    return (
      <Captura
        titulo="Foto"
        guia="Que se vean el producto y el daño"
        onBack={() => setCamara(false)}
        onFoto={async (b) => {
          setCamara(false);
          setFoto(await nuevaFoto(perfil, b, 'apunte'));
          void entender({ imagen: b });
        }}
      />
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Apuntar" sub="Enséñalo o cuéntalo" />
      <Body>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button onClick={() => setCamara(true)} variant="secondary" disabled={ocupado} icon={<IconFoto size={22} />} style={{ flex: 1 }}>
            Foto
          </Button>
          <BotonVoz ocupado={ocupado} onAudio={(audio) => void entender({ audio })} onFallo={() => setAviso({ titulo: 'No hay acceso al micrófono' })}>
            Contarlo
          </BotonVoz>
        </div>
        {aviso && <Aviso titulo={aviso.titulo}>{aviso.texto}</Aviso>}
        {foto && <FotoGuardada foto={foto} size={120} />}
        <Segmented
          label="Qué ha pasado"
          value={d.tipo}
          onChange={(tipo) => setD({ ...d, tipo })}
          options={[
            { value: 'rotura', label: 'Rotura', icon: null },
            { value: 'merma', label: 'Merma', icon: null },
            { value: 'aviso', label: 'Aviso', icon: null },
          ]}
        />
        <Campo label="Producto" value={d.producto} onChange={(producto) => setD({ ...d, producto })} />
        {d.tipo !== 'aviso' && (
          <>
            <Cantidad label="Cantidad" value={d.cantidad} onChange={(n) => setD({ ...d, cantidad: n })} />
            <Campo label="Unidad (cajas, kilos…)" value={d.unidad} onChange={(unidad) => setD({ ...d, unidad })} />
          </>
        )}
        <Campo label="Qué ha pasado" value={d.motivo} onChange={(motivo) => setD({ ...d, motivo })} />
      </Body>
      <Footer>
        <Button
          disabled={ocupado || (d.tipo === 'aviso' ? !d.motivo.trim() : !d.producto.trim() || d.cantidad === null)}
          onClick={async () => {
            const p = { ...d, id: crypto.randomUUID(), ocurrido_at: new Date().toISOString(), fotos: foto ? [foto] : [] };
            await encolar(perfil, 'guardar_apunte', { p });
            onListo();
          }}
          style={{ flex: 1 }}
        >
          Confirmar
        </Button>
      </Footer>
    </div>
  );
}

const ACCIONES = [
  { value: 'rebajar', label: 'Rebajar' },
  { value: 'donar', label: 'Donar' },
  { value: 'tirar', label: 'Tirar' },
  { value: 'nada', label: 'Dejar' },
] as const;

export function Responder({ perfil, tarea, onBack, onListo }: { perfil: Perfil; tarea: Tarea; onBack: () => void; onListo: (texto: string) => void }) {
  const [quedan, setQuedan] = useState<number | null>(null);
  const [accion, setAccion] = useState<(typeof ACCIONES)[number]['value']>('rebajar');
  const responder = async (cuantas: number | null, texto: string) => {
    await encolar(perfil, 'responder_tarea', { tarea: tarea.id, cuantas, que: cuantas ? accion : 'nada' });
    onListo(texto);
  };
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={tarea.producto} sub={tarea.motivo} />
      <Body>
        <Cantidad label="¿Cuántos quedan?" hint="cero si ya no hay" value={quedan} onChange={setQuedan} />
        {!!quedan && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Qué hacemos con {quedan === 1 ? 'él' : `los ${cantidad(quedan)}`}?</SectionTitle>
            <Segmented label="Qué hacer" value={accion} onChange={setAccion} options={ACCIONES.map((a) => ({ ...a, icon: null }))} />
          </div>
        )}
      </Body>
      <Footer>
        <Button onClick={() => void responder(null, 'Tarea saltada')} variant="secondary">
          Saltar
        </Button>
        <Button onClick={() => void responder(quedan, 'Tarea hecha')} disabled={quedan === null} style={{ flex: 1 }}>
          Guardar
        </Button>
      </Footer>
    </div>
  );
}
