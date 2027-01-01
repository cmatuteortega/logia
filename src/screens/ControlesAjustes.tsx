import { useRef, useState } from 'react';
import { limiteTexto, PLANTILLAS, type Cada, type ControlTienda, type Plantilla } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconLimpieza, IconTemperatura } from '../components/icons';
import { aNumero, StepperRow } from '../components/Stepper';
import { Aviso, Body, Button, Campo, CampoLargo, Casilla, Desplegable, Footer, ListRow, Marca, Nota, RADIUS, SectionTitle, Segmented, Vacio } from '../components/ui';
import { cadaTexto, controlesDe, reglaTexto } from '../datos/controles';
import { useFuente, type NuevoControl } from '../datos/fuente';

const TODOS = [1, 2, 3, 4, 5, 6, 7];
const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const CADA: Record<Cada, string> = { dia: 'Cada día', semana: 'Cada semana', mes: 'Cada mes', entrega: 'En cada entrega' };

type Datos = Pick<ControlTienda, 'tipo' | 'nombre' | 'instrucciones' | 'minimo' | 'maximo' | 'cada' | 'veces' | 'dias'>;
const soloDatos = ({ tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias }: Datos): Datos => ({ tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias });
const dePlantilla = (p: Plantilla): Datos => soloDatos({ veces: 1, dias: TODOS, ...p });
const VACIO: Datos = { tipo: 'hecho', nombre: '', instrucciones: '', minimo: null, maximo: null, cada: 'dia', veces: 1, dias: TODOS };

type Vista = { s: 'lista' } | { s: 'elegir' } | { s: 'form'; control: ControlTienda | null };
type Props = { tienda: string; onTienda: (id: string) => void; onBack: () => void; onHecho: (msg: string) => void };

/** What each store checks. It is copied from the plan of the chain: Alba does not write one. */
export default function ControlesAjustes({ tienda, onTienda, onBack, onHecho }: Props) {
  const { datos, cola, guardarControles } = useFuente();
  const [vista, setVista] = useState<Vista>({ s: 'lista' });
  const [copiando, setCopiando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const suyos = controlesDe(datos, tienda);
  const tiendas = Object.entries(datos.tiendas).sort((a, b) => a[1].localeCompare(b[1]));
  const conControles = tiendas.filter(([id]) => id !== tienda && controlesDe(datos, id).length > 0);
  const lista = () => setVista({ s: 'lista' });
  const hecho = (msg: string) => {
    lista();
    onHecho(msg);
  };

  if (vista.s === 'elegir') return <Elegir tienda={tienda} onBack={lista} onOtro={() => setVista({ s: 'form', control: null })} onHecho={hecho} />;
  if (vista.s === 'form') return <Form key={vista.control?.id} tienda={tienda} control={vista.control} onBack={lista} onHecho={hecho} />;

  const copiar = async (de: string) => {
    setCopiando(true);
    setFallo(false);
    try {
      await guardarControles(controlesDe(datos, de).map((c) => ({ ...soloDatos(c), id: crypto.randomUUID(), tienda_id: tienda, sustituye: null })));
      onHecho('Controles copiados');
    } catch {
      setFallo(true);
    }
    setCopiando(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Controles de las tiendas" sub="Cópialos de tu plan APPCC" />
      <Body>
        {!cola.online && <Aviso titulo="Sin cobertura">Los controles solo se pueden cambiar con conexión.</Aviso>}
        {tiendas.length > 1 && <Desplegable label="Tienda" value={tienda} onChange={onTienda} options={tiendas.map(([value, label]) => ({ value, label }))} />}
        {suyos.length > 0 ? (
          <div>
            {suyos.map((c, i) => (
              <ListRow
                key={c.id}
                lead={<Marca>{c.tipo === 'temperatura' ? <IconTemperatura size={22} /> : <IconLimpieza size={22} />}</Marca>}
                title={c.nombre}
                sub={reglaTexto(c)}
                onClick={() => setVista({ s: 'form', control: c })}
                last={i === suyos.length - 1}
              />
            ))}
          </div>
        ) : (
          <>
            <Vacio>Elige de una lista ya preparada lo que tu plan pide mirar, y ajusta los límites y las veces. Cada tienda lo verá en su móvil desde hoy.</Vacio>
            {conControles.length > 0 && (
              <div>
                <SectionTitle>O copia los de otra tienda</SectionTitle>
                {conControles.map(([id, nombre], i) => (
                  <ListRow key={id} title={nombre} sub={`${controlesDe(datos, id).length} controles`} onClick={copiando || !cola.online ? undefined : () => void copiar(id)} last={i === conControles.length - 1} />
                ))}
              </div>
            )}
          </>
        )}
        {fallo && <Aviso tono="alerta" titulo="No se ha podido guardar">Comprueba la conexión y vuelve a intentarlo.</Aviso>}
        <Nota>Alba recoge los registros; no escribe el plan ni sustituye a quien te lo lleva. Que revise esta lista antes de dejar el papel.</Nota>
      </Body>
      <Footer>
        <Button onClick={() => setVista({ s: 'elegir' })} disabled={!cola.online} style={{ flex: 1 }}>
          Añadir controles
        </Button>
      </Footer>
    </div>
  );
}

/** One id per store that is kept while the person tries again, so nothing gets set twice. */
function useIds() {
  const ids = useRef(new Map<string, string>());
  return (k: string) => {
    if (!ids.current.has(k)) ids.current.set(k, crypto.randomUUID());
    return ids.current.get(k)!;
  };
}

function useGuardar(onHecho: (msg: string) => void) {
  const { guardarControles } = useFuente();
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const hacer = async (fn: () => Promise<void>, msg: string) => {
    setGuardando(true);
    setFallo(false);
    try {
      await fn();
      return onHecho(msg);
    } catch {
      setFallo(true);
    }
    setGuardando(false);
  };
  return { guardando, fallo, hacer, guardar: (cs: NuevoControl[], msg: string) => hacer(() => guardarControles(cs), msg) };
}

const TodasLasTiendas = ({ marcada, onCambiar }: { marcada: boolean; onCambiar: (v: boolean) => void }) => {
  const { datos } = useFuente();
  const n = Object.keys(datos.tiendas).length;
  return n > 1 ? <Casilla marcada={marcada} onCambiar={onCambiar}>En las {n} tiendas, no solo en esta</Casilla> : null;
};

function Elegir({ tienda, onBack, onOtro, onHecho }: { tienda: string; onBack: () => void; onOtro: () => void; onHecho: (msg: string) => void }) {
  const { datos } = useFuente();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [todas, setTodas] = useState(false);
  const id = useIds();
  const { guardando, fallo, guardar } = useGuardar(onHecho);
  const tiene = (t: string, nombre: string) => controlesDe(datos, t).some((c) => c.nombre === nombre);
  const destinos = todas ? Object.keys(datos.tiendas) : [tienda];

  const añadir = () =>
    guardar(
      PLANTILLAS.flatMap((g) => g.controles)
        .filter((p) => elegidos.has(p.nombre))
        .flatMap((p) => destinos.filter((t) => !tiene(t, p.nombre)).map((t) => ({ ...dePlantilla(p), id: id(`${t} ${p.nombre}`), tienda_id: t, sustituye: null }))),
      elegidos.size === 1 ? 'Control añadido' : `${elegidos.size} controles añadidos`,
    );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Añadir controles" sub="Después puedes cambiar cada uno" />
      <Body>
        {PLANTILLAS.map((g) => (
          <div key={g.grupo}>
            <SectionTitle>{g.grupo}</SectionTitle>
            {g.controles.map((p) => {
              const ya = tiene(tienda, p.nombre);
              return (
                <div key={p.nombre} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', opacity: ya && !todas ? 0.55 : 1 }}>
                  <Casilla
                    marcada={elegidos.has(p.nombre)}
                    onCambiar={(si) => {
                      if (ya && !todas) return;
                      const x = new Set(elegidos);
                      if (si) x.add(p.nombre);
                      else x.delete(p.nombre);
                      setElegidos(x);
                    }}
                  >
                    <span style={{ display: 'block', fontWeight: 600 }}>{p.nombre}</span>
                    <Nota>{[ya ? 'Ya está en esta tienda' : [limiteTexto(p), cadaTexto({ veces: 1, dias: TODOS, ...p })].filter(Boolean).join(' · '), p.nota].filter(Boolean).join('. ')}</Nota>
                  </Casilla>
                </div>
              );
            })}
          </div>
        ))}
        <Button onClick={onOtro} variant="secondary">
          Otro que no está en la lista
        </Button>
        <Nota>Si en una misma cámara hay productos distintos, manda el límite más bajo. El límite es el del producto, no el del aire.</Nota>
        {fallo && <Aviso tono="alerta" titulo="No se ha podido guardar">Comprueba la conexión y vuelve a intentarlo.</Aviso>}
      </Body>
      <div style={{ padding: '4px 16px 0', borderTop: '1px solid var(--border)' }}>
        <TodasLasTiendas marcada={todas} onCambiar={setTodas} />
      </div>
      <Footer>
        <Button onClick={() => void añadir()} disabled={!elegidos.size || guardando} style={{ flex: 1 }}>
          {guardando ? 'Guardando…' : elegidos.size > 1 ? `Añadir ${elegidos.size}` : 'Añadir'}
        </Button>
      </Footer>
    </div>
  );
}

const aTexto = (n: number | null) => (n === null ? '' : String(n).replace('-', '−').replace('.', ','));
/** Null when it is empty, undefined when it cannot be read. */
const aGrados = (t: string): number | null | undefined => {
  const limpio = t.trim().replace(/^[-−]\s*/, '');
  if (!limpio) return t.trim() ? undefined : null;
  const n = aNumero(limpio);
  return n === null || n > 150 ? undefined : /^\s*[-−]/.test(t) ? -n : n;
};

function Form({ tienda, control, onBack, onHecho }: { tienda: string; control: ControlTienda | null; onBack: () => void; onHecho: (msg: string) => void }) {
  const { datos, quitarControl } = useFuente();
  const [d, setD] = useState<Datos>(control ? soloDatos(control) : VACIO);
  const [min, setMin] = useState(aTexto(d.minimo));
  const [max, setMax] = useState(aTexto(d.maximo));
  const [todas, setTodas] = useState(false);
  const [seguro, setSeguro] = useState(false);
  const id = useIds();
  const { guardando, fallo, guardar, hacer } = useGuardar(onHecho);
  const cambiar = (c: Partial<Datos>) => setD((x) => ({ ...x, ...c }));
  const [minimo, maximo] = d.tipo === 'temperatura' ? [aGrados(min), aGrados(max)] : [null, null];
  const nombre = d.nombre.trim();
  const limites = d.tipo === 'hecho' || (minimo !== undefined && maximo !== undefined && (minimo !== null || maximo !== null) && (minimo === null || maximo === null || minimo <= maximo));
  const nuevo = { ...d, nombre, instrucciones: d.instrucciones.trim(), minimo: minimo ?? null, maximo: maximo ?? null, veces: d.cada === 'dia' ? d.veces : 1 };
  const igual = !!control && JSON.stringify(nuevo) === JSON.stringify(soloDatos(control));

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={control ? control.nombre : 'Otro control'} sub={datos.tiendas[tienda]} />
      <Body>
        <Campo label="Qué se mira" value={d.nombre} onChange={(t) => cambiar({ nombre: t.slice(0, 80) })} />
        {!control && <Segmented label="Tipo" value={d.tipo} onChange={(tipo) => cambiar({ tipo })} options={[{ value: 'hecho', label: 'Hecho o no' }, { value: 'temperatura', label: 'Temperatura' }]} />}
        {d.tipo === 'temperatura' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <Campo label="Mínimo (°C)" value={min} onChange={setMin} />
              <Campo label="Máximo (°C)" value={max} onChange={setMax} />
            </div>
            <Nota>Deja vacío el que no haga falta. Para congelados, −18 de máximo.</Nota>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Cada cuánto</SectionTitle>
          <Desplegable label="Cada cuánto" value={d.cada} onChange={(cada) => cambiar({ cada })} options={(Object.keys(CADA) as Cada[]).map((value) => ({ value, label: CADA[value] }))} />
          {d.cada === 'dia' && (
            <>
              <StepperRow label="Veces al día" value={d.veces} onChange={(n) => cambiar({ veces: Math.min(6, Math.max(1, n ?? 1)) })} escribir={false} />
              <div role="group" aria-label="Días" style={{ display: 'flex', gap: 6 }}>
                {TODOS.map((n) => {
                  const on = d.dias.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={on}
                      aria-label={SEMANA[n - 1]}
                      // Never none: a check of no day is one that was taken away.
                      onClick={() => (on && d.dias.length === 1 ? undefined : cambiar({ dias: TODOS.filter((x) => (x === n ? !on : d.dias.includes(x))) }))}
                      style={{ appearance: 'none', flex: '1 1 0', height: 48, padding: 0, borderRadius: RADIUS, border: `1px solid ${on ? 'var(--primary)' : 'var(--border)'}`, background: on ? 'var(--primary)' : 'var(--card)', color: on ? 'var(--primary-foreground)' : 'var(--muted-foreground)', font: '600 15px/1 var(--font-sans)', cursor: 'pointer' }}
                    >
                      {DIAS[n - 1]}
                    </button>
                  );
                })}
              </div>
              <Nota>Quita los días que no abre la tienda. Un festivo suelto lo marca el encargado cuando pase.</Nota>
            </>
          )}
        </div>
        <CampoLargo label="Qué hacer si va mal (opcional)" value={d.instrucciones} onChange={(t) => cambiar({ instrucciones: t.slice(0, 600) })} />
        {control ? <Nota>El cambio vale desde hoy. Lo que ya está anotado se queda con el límite que tenía su día.</Nota> : <TodasLasTiendas marcada={todas} onCambiar={setTodas} />}
        {seguro && <Aviso tono="alerta" titulo="La tienda dejará de verlo">Lo que ya está anotado se conserva y sigue saliendo en las descargas.</Aviso>}
        {fallo && <Aviso tono="alerta" titulo="No se ha podido guardar">Comprueba la conexión. Si otra persona lo ha cambiado a la vez, vuelve atrás y ábrelo de nuevo.</Aviso>}
      </Body>
      <Footer>
        {control && (
          <Button onClick={() => (seguro ? void hacer(() => quitarControl(control.id), 'Control quitado') : setSeguro(true))} disabled={guardando} variant={seguro ? 'danger' : 'dangerOutline'}>
            {seguro ? '¿Seguro? Quitar' : 'Quitar'}
          </Button>
        )}
        <Button
          onClick={() =>
            void guardar(
              (control || !todas ? [tienda] : Object.keys(datos.tiendas)).map((t) => ({ ...nuevo, id: id(t), tienda_id: t, sustituye: control?.id ?? null })),
              control ? 'Control cambiado' : 'Control añadido',
            )
          }
          disabled={!nombre || !limites || igual || guardando}
          style={{ flex: 1 }}
        >
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </Footer>
    </div>
  );
}
