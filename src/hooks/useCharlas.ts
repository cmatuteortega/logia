import { useEffect, useRef, useState } from 'react';
import { nueva, porFecha, porResumir, recientes, repasar, retomable, sinContestar, type Charla } from '../datos/charlas';
import { ErrorLectura, useFuente } from '../datos/fuente';
import type { OrigenAlba, Turno } from '../datos/tipos';

const SIN_RESPUESTA = 'Me quedé a medias con esto.';

/** The conversations of this person: which one is open, what is being answered, and keeping them
 *  on the phone. An answer always lands in the conversation that asked. */
export function useCharlas() {
  const fuente = useFuente();
  const f = useRef(fuente);
  f.current = fuente;
  // The list is also read from answers that arrive later, so the reference is the one that counts.
  const lista = useRef<Charla[]>([]);
  const [charlas, setCharlas] = useState<Charla[]>([]);
  const activa = useRef<string | null>(null);
  const [activaId, setActivaId] = useState<string | null>(null);
  const [pensando, setPensando] = useState<ReadonlySet<string>>(new Set());
  const enCurso = useRef(new Set<string>());

  const mostrar = (cs: Charla[]) => {
    lista.current = porFecha(cs);
    setCharlas(lista.current);
  };
  const de = (id: string | null) => lista.current.find((c) => c.id === id);
  const poner = (c: Charla) => {
    mostrar([c, ...lista.current.filter((x) => x.id !== c.id)]);
    void f.current.charlas.guardar(c).catch(() => {});
  };
  /** Nothing happens if it was deleted meanwhile. */
  const cambiar = (id: string, fn: (c: Charla) => Charla) => {
    const c = de(id);
    if (c) poner(fn(c));
  };
  const elegir = (id: string | null) => {
    activa.current = id;
    setActivaId(id);
  };
  const ocupar = (id: string, si: boolean) => {
    if (si) enCurso.current.add(id);
    else enCurso.current.delete(id);
    setPensando(new Set(enCurso.current));
  };

  useEffect(() => {
    let vivo = true;
    void f.current.charlas.todas().then((guardadas) => {
      if (!vivo) return;
      const { quedan, sobran } = repasar(guardadas, Date.now());
      for (const c of sobran) void f.current.charlas.borrar(c.id).catch(() => {});
      const yaEstan = new Set(lista.current.map((c) => c.id));
      mostrar([...lista.current, ...quedan.filter((c) => !yaEstan.has(c.id)).map((c) => sinContestar(c, SIN_RESPUESTA))]);
    }).catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  /** Keeps what is sent short without losing the thread. If it fails, the next turn tries again. */
  const compactar = async (id: string) => {
    const c = de(id);
    const p = c && porResumir(c);
    if (!p) return;
    const resumen = await f.current.resumir(p.turnos, c.resumen).catch(() => '');
    if (resumen) cambiar(id, (x) => ({ ...x, resumen, resumidos: p.hasta }));
  };

  const preguntar = async (id: string, q: string, foto?: Blob) => {
    const antes = de(id)!;
    const ahora = () => new Date().toISOString();
    const pregunta: Turno = { role: 'user', text: q, ...(foto && { foto }), at: ahora() };
    poner({ ...antes, tocada_at: pregunta.at!, turnos: [...antes.turnos, pregunta] });
    ocupar(id, true);
    try {
      const { visto, ...r } = await f.current.preguntar(q, recientes(antes), antes.resumen, foto);
      // What was seen goes with the question it came in: from now on it stands for the photo.
      cambiar(id, (c) => ({ ...c, tocada_at: ahora(), turnos: [...c.turnos.map((t) => (visto && t.at === pregunta.at ? { ...t, visto } : t)), { ...r, at: ahora() }] }));
      void compactar(id);
    } catch (e) {
      const sinRed = e instanceof ErrorLectura && e.fallo === 'sin_conexion';
      cambiar(id, (c) => sinContestar(c, sinRed ? 'Ahora no tengo conexión. Lo ya registrado puedes verlo en Revisar y en Buscar.' : 'No he podido responder.'));
    }
    ocupar(id, false);
  };

  return {
    charlas,
    activa: charlas.find((c) => c.id === activaId) ?? null,
    pensando,
    /** From outside the chat: goes on with the last one only if it was a moment ago. */
    entrar() {
      const ultima = lista.current[0];
      elegir(retomable(ultima, Date.now()) ? ultima.id : null);
    },
    elegir,
    /** False when the open conversation is still waiting for an answer. */
    enviar(texto: string, foto?: Blob): boolean {
      const q = texto.trim();
      if ((!q && !foto) || (activa.current && enCurso.current.has(activa.current))) return false;
      let c = de(activa.current);
      if (!c) {
        c = nueva(q || 'Una foto', crypto.randomUUID(), Date.now());
        mostrar([c, ...lista.current]);
        elegir(c.id);
      }
      void preguntar(c.id, q, foto);
      return true;
    },
    /** Asks again what was left without an answer. */
    reintentar() {
      const c = de(activa.current);
      const pregunta = c?.turnos.at(-2);
      if (!c || enCurso.current.has(c.id) || !pregunta?.fallo || pregunta.role !== 'user') return;
      mostrar(lista.current.map((x) => (x.id === c.id ? { ...c, turnos: c.turnos.slice(0, -2) } : x)));
      void preguntar(c.id, pregunta.text, pregunta.foto);
    },
    /** What the button offered is done: it must not be registered twice. */
    hecha({ charla, turno, accion }: OrigenAlba) {
      cambiar(charla, (c) => ({ ...c, turnos: c.turnos.map((t, i) => (i === turno ? { ...t, hechas: [...(t.hechas ?? []), accion] } : t)) }));
    },
    fijar: (id: string) => cambiar(id, (c) => ({ ...c, fijada: !c.fijada })),
    borrar(ids: string[]) {
      if (activa.current && ids.includes(activa.current)) elegir(null);
      mostrar(lista.current.filter((c) => !ids.includes(c.id)));
      for (const id of ids) void f.current.charlas.borrar(id).catch(() => {});
    },
  };
}
