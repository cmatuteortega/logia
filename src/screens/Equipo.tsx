import { useEffect, useRef, useState } from 'react';
import Header from '../components/Header';
import { IconCuenta, IconEquipo, IconEtiqueta } from '../components/icons';
import { Aviso, Body, Button, Campo, Desplegable, Footer, LinkButton, ListRow, Marca, RADIUS, SectionTitle, Segmented, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { diaTexto, esHoy } from '../datos/logica';
import { crearCodigo, dibujarQr } from '../datos/tarjeta';
import type { Persona } from '../datos/tipos';
import { useServidor } from '../hooks/useServidor';

type Vista = { s: 'lista' } | { s: 'alta' } | { s: 'persona'; persona: Persona } | { s: 'tarjeta'; nombre: string; tienda: string; codigo: string };

const tarjetaDe = ({ tarjeta_desde: t }: Persona) => (!t ? 'sin tarjeta' : esHoy(t) ? 'tarjeta de hoy' : `tarjeta del ${diaTexto(t)}`);

const FALLO = <Aviso tono="alerta" titulo="No se ha podido hacer">Comprueba la conexión y vuelve a intentarlo.</Aviso>;

/** Who works in the stores and the badges they carry. */
export default function Equipo({ onBack, onHecho }: { onBack: () => void; onHecho: (msg: string) => void }) {
  const { verEquipo, datos } = useFuente();
  const { datos: equipo, fallo, recargar } = useServidor(verEquipo);
  const [vista, setVista] = useState<Vista>({ s: 'lista' });
  const lista = () => {
    setVista({ s: 'lista' });
    void recargar();
  };
  const tienda = (id: string | null) => (id ? datos.tiendas[id] ?? '' : '');

  if (vista.s === 'alta') return <Alta onBack={lista} onTarjeta={(t) => setVista({ s: 'tarjeta', ...t })} />;
  if (vista.s === 'tarjeta') return <Tarjeta {...vista} onHecho={lista} />;
  if (vista.s === 'persona')
    return (
      <Ficha
        persona={vista.persona}
        tienda={tienda(vista.persona.tienda_id)}
        onBack={lista}
        onTarjeta={(t) => setVista({ s: 'tarjeta', ...t })}
        onRol={(e) => {
          lista();
          onHecho(`${vista.persona.nombre} ${e ? 'lleva ahora la tienda' : 'ya no lleva la tienda'}`);
        }}
        onBaja={() => {
          lista();
          onHecho(`${vista.persona.nombre} ya no puede entrar`);
        }}
      />
    );

  const deTienda = equipo?.filter((p) => !p.oficina) ?? [];
  const deOficina = equipo?.filter((p) => p.oficina) ?? [];
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Equipo y tarjetas" />
      <Body>
        {fallo && <Aviso titulo="No se ha podido traer" accion={<LinkButton onClick={() => void recargar()}>Reintentar</LinkButton>}>Hace falta conexión.</Aviso>}
        {!equipo && !fallo && <Vacio>Buscando…</Vacio>}
        {equipo && (
          <>
            <div>
              <SectionTitle>En las tiendas</SectionTitle>
              {deTienda.map((p, i) => (
                <ListRow
                  key={p.id}
                  title={p.nombre}
                  sub={`${p.encargado ? 'Encargado · ' : ''}${tienda(p.tienda_id)} · ${tarjetaDe(p)}`}
                  onClick={() => setVista({ s: 'persona', persona: p })}
                  last={i === deTienda.length - 1}
                />
              ))}
              {!deTienda.length && <Vacio>Todavía no hay nadie.</Vacio>}
            </div>
            <div>
              <SectionTitle>Responsables y oficina</SectionTitle>
              {deOficina.map((p, i) => (
                <ListRow key={p.id} title={p.nombre} sub={tienda(p.tienda_id) || 'Oficina'} last={i === deOficina.length - 1} />
              ))}
              <Vacio>Entran con correo y contraseña. Para añadir o quitar a alguien aquí, habla con el equipo de Alba.</Vacio>
            </div>
          </>
        )}
      </Body>
      <Footer>
        <Button onClick={() => setVista({ s: 'alta' })} style={{ flex: 1 }}>
          Añadir a alguien
        </Button>
      </Footer>
    </div>
  );
}

const PUESTO = {
  tienda: 'Podrá recibir, contar, apuntar caducidades y registrar roturas en su tienda. No ve importes ni reclamaciones.',
  encargado: 'Además, decide las diferencias de su tienda y aprueba las roturas que registren los demás. No ve reclamaciones ni las otras tiendas.',
};

type DatosTarjeta = { nombre: string; tienda: string; codigo: string };

function Alta({ onBack, onTarjeta }: { onBack: () => void; onTarjeta: (t: DatosTarjeta) => void }) {
  const { datos, darAlta } = useFuente();
  const tiendas = Object.entries(datos.tiendas).sort((a, b) => a[1].localeCompare(b[1]));
  const [nombre, setNombre] = useState('');
  const [tienda, setTienda] = useState<string | null>(tiendas.length === 1 ? tiendas[0][0] : null);
  const [puesto, setPuesto] = useState<keyof typeof PUESTO>('tienda');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState(false);
  // The same person and the same badge if it has to be tried again.
  const nueva = useRef({ id: crypto.randomUUID(), codigo: crearCodigo() });
  const limpio = nombre.trim();

  const crear = async () => {
    setEnviando(true);
    setFallo(false);
    try {
      await darAlta({ ...nueva.current, nombre: limpio, tienda_id: tienda!, encargado: puesto === 'encargado' });
      return onTarjeta({ nombre: limpio, tienda: datos.tiendas[tienda!], codigo: nueva.current.codigo });
    } catch {
      setFallo(true);
    }
    setEnviando(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Añadir a alguien" sub="Entra con una tarjeta, sin correo ni contraseña" />
      <Body>
        <Campo label="Nombre" value={nombre} onChange={(t) => setNombre(t.slice(0, 80))} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Tienda</SectionTitle>
          <Desplegable label="Tienda" value={tienda} onChange={setTienda} options={tiendas.map(([value, label]) => ({ value, label }))} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Puesto</SectionTitle>
          <Segmented label="Puesto" value={puesto} onChange={setPuesto} options={[{ value: 'tienda', label: 'Empleado' }, { value: 'encargado', label: 'Encargado' }]} />
        </div>
        <Vacio>{PUESTO[puesto]}</Vacio>
        {fallo && FALLO}
      </Body>
      <Footer>
        <Button onClick={() => void crear()} disabled={!limpio || !tienda || enviando} style={{ flex: 1 }}>
          {enviando ? 'Creando…' : 'Crear su tarjeta'}
        </Button>
      </Footer>
    </div>
  );
}

function Ficha({ persona, tienda, onBack, onTarjeta, onRol, onBaja }: { persona: Persona; tienda: string; onBack: () => void; onTarjeta: (t: DatosTarjeta) => void; onRol: (encargado: boolean) => void; onBaja: () => void }) {
  const { nuevaTarjeta, cambiarRol, darBaja } = useFuente();
  const [seguro, setSeguro] = useState<'tarjeta' | 'rol' | 'baja' | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const codigo = useRef(crearCodigo());

  const hacer = async (fn: () => Promise<void>, luego: () => void) => {
    setEnviando(true);
    setFallo(false);
    try {
      await fn();
      return luego();
    } catch {
      setFallo(true);
    }
    setEnviando(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={persona.nombre} sub={tienda} />
      <Body>
        <div>
          <ListRow
            lead={<Marca><IconEtiqueta /></Marca>}
            title="Tarjeta nueva"
            sub="Si la ha perdido o se ha estropeado"
            onClick={() => setSeguro('tarjeta')}
          />
          <ListRow
            lead={<Marca><IconEquipo /></Marca>}
            title={persona.encargado ? 'Ya no lleva la tienda' : 'Hacer encargado'}
            sub={persona.encargado ? 'Vuelve a ser un empleado más' : 'Decide diferencias y roturas de su tienda'}
            onClick={() => setSeguro('rol')}
          />
          <ListRow
            lead={<Marca color="var(--destructive)"><IconCuenta /></Marca>}
            title="Dar de baja"
            sub="Ya no trabaja aquí"
            onClick={() => setSeguro('baja')}
            last
          />
        </div>
        {seguro === 'tarjeta' && <Aviso titulo="La tarjeta que tiene deja de abrir la app">Si ya ha entrado en su móvil, puede seguir trabajando en él.</Aviso>}
        {seguro === 'rol' && <Aviso titulo="Su tarjeta sigue siendo la misma">{PUESTO[persona.encargado ? 'tienda' : 'encargado']} Lo verá la próxima vez que abra la app con conexión.</Aviso>}
        {seguro === 'baja' && (
          <Aviso tono="alerta" titulo={`${persona.nombre} no podrá volver a entrar`}>
            Lo que haya hecho se queda en el historial con su nombre. Lo que tenga sin enviar en su móvil se pierde: que lo envíe antes.
          </Aviso>
        )}
        {fallo && FALLO}
      </Body>
      {seguro && (
        <Footer>
          <Button onClick={() => setSeguro(null)} variant="secondary">
            Cancelar
          </Button>
          {seguro === 'tarjeta' ? (
            <Button
              disabled={enviando}
              onClick={() => void hacer(() => nuevaTarjeta(persona.id, codigo.current), () => onTarjeta({ nombre: persona.nombre, tienda, codigo: codigo.current }))}
              style={{ flex: 1 }}
            >
              {enviando ? 'Creando…' : 'Crear tarjeta'}
            </Button>
          ) : seguro === 'rol' ? (
            <Button disabled={enviando} onClick={() => void hacer(() => cambiarRol(persona.id, !persona.encargado), () => onRol(!persona.encargado))} style={{ flex: 1 }}>
              {enviando ? 'Cambiando…' : 'Cambiar'}
            </Button>
          ) : (
            <Button disabled={enviando} variant="danger" onClick={() => void hacer(() => darBaja(persona.id), onBaja)} style={{ flex: 1 }}>
              {enviando ? 'Quitando…' : 'Quitar el acceso'}
            </Button>
          )}
        </Footer>
      )}
    </div>
  );
}

/** Shown once: nobody keeps the code, so leaving here means making another badge. */
function Tarjeta({ nombre, tienda, codigo, onHecho }: DatosTarjeta & { onHecho: () => void }) {
  const { demo } = useFuente();
  const [qr, setQr] = useState<{ d: string; lado: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    void dibujarQr(codigo).then((q) => vivo && setQr(q));
    return () => {
      vivo = false;
    };
  }, [codigo]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onHecho} title="Su tarjeta" sub="Solo se enseña ahora" />
      <Body>
        {/* White whatever the theme, with the margin a reader needs. */}
        <div
          style={{
            alignSelf: 'center',
            width: 272,
            boxSizing: 'border-box',
            padding: 26,
            borderRadius: RADIUS,
            border: '1px solid var(--border)',
            background: '#fff',
            color: '#000',
            textAlign: 'center',
          }}
        >
          <div style={{ width: 218, height: 218 }}>
            {qr && (
              <svg role="img" aria-label={`Tarjeta de ${nombre}`} width="100%" height="100%" viewBox={`0 0 ${qr.lado} ${qr.lado}`} shapeRendering="crispEdges">
                <path d={qr.d} />
              </svg>
            )}
          </div>
          <div style={{ marginTop: 16, font: '400 20px/1.2 var(--font-heading)' }}>{nombre}</div>
          <div style={{ marginTop: 4, font: '400 14px/1.25 var(--font-sans)' }}>{tienda}</div>
        </div>
        <Aviso titulo="Que la escanee ahora con su móvil">
          Así entra ya en la app. Para que la lleve encima, haz una captura de pantalla, imprímela y bórrala: quien tenga esta imagen puede entrar en su nombre.
        </Aviso>
        {demo && <Vacio>En la demostración esta tarjeta no abre nada.</Vacio>}
      </Body>
      <Footer>
        <Button onClick={onHecho} style={{ flex: 1 }}>
          Hecho
        </Button>
      </Footer>
    </div>
  );
}
