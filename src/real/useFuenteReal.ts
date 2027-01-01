import { useEffect, useMemo, useState } from 'react';
import { ErrorLectura, type Fuente, type Rechazado } from '../datos/fuente';
import { conPaginas } from '../datos/lectura';
import { derivar } from '../datos/logica';
import { crearCodigo, huellaDe } from '../datos/tarjeta';
import type { Base, DatosHistorico, Descarga, FilaHistorico, FotoRef, Persona, Usuario } from '../datos/tipos';
import { borrar, editar, escuchar, esperaA, guardar, todos, una, type EntregaLocal, type OperacionLocal } from './almacen';
import { codigoDeBarras } from './codigo';
import { refrescar, traerEntrega, VACIA } from './copia';
import { db, leer, preguntarAlba, resumirAlba } from './supabase';
import { useRecordatorios } from './recordatorios';
import { arrancar, avisarAgente, pronto, reintentar, sincronizar } from './sync';

/** Where suppliers answer: the site Vercel serves (`landing/`). */
const WEB = (import.meta.env.VITE_WEB_URL || 'https://albaai.vercel.app').replace(/\/$/, '');

type Movil = { base: Base; entregas: EntregaLocal[]; ops: OperacionLocal[]; pendientes: number; bloqueados: number; rechazados: Rechazado[] };
const SIN_RESPUESTA = { enviada_at: null, respuesta: null, insistida_at: null, reclamado: null };
const NADA: Movil = { base: VACIA, entregas: [], ops: [], pendientes: 0, bloqueados: 0, rechazados: [] };

const titulo = ({ rpc, args: a }: OperacionLocal) =>
  ({
    guardar_rotura: () => `Rotura de ${a.p.nombre}`,
    guardar_recuento: () => `Recuento de ${a.p.nombre}`,
    guardar_producto: () => `Ficha de ${a.p.nombre}`,
    revisar_linea: () => 'Revisión de una diferencia',
    responder_tarea: () => 'Tarea de caducidad',
    responder_lote: () => `Cuántas quedan de ${a.p.nombre}`,
    guardar_lote: () => `Caducidad de ${a.p.nombre}`,
    guardar_relevo: () => 'Nota de relevo',
    ver_relevo: () => 'Nota de relevo leída',
    guardar_registro: () => 'Un control de la tienda',
    revisar_registro: () => 'Un control mirado',
    marcar_cierre: () => 'Un día con la tienda cerrada',
    decidir_rotura: () => 'Decisión sobre una rotura',
  })[rpc]();

async function leerMovil(u: string): Promise<Movil> {
  const [copia, entregas, operaciones, fotos] = await Promise.all([una('copia', u), todos('entregas', u), todos('operaciones', u), todos('fotos', u)]);
  const cola = [...entregas.filter((e) => e.rev > e.revSubida), ...operaciones.filter((o) => !o.subida), ...fotos.filter((f) => !f.subida)];
  const bloqueados = operaciones.filter((o) => !o.subida && !o.error && esperaA(o, entregas)?.error).length;
  const rechazados = [
    ...entregas.filter((e) => e.error).map((e) => ({ id: e.id, titulo: `Recepción de ${e.proveedor || 'proveedor sin nombre'}`, motivo: e.error!, olvidable: false })),
    ...operaciones.filter((o) => o.error).map((o) => ({ id: o.id, titulo: titulo(o), motivo: o.error!, olvidable: true })),
    ...fotos.filter((f) => f.error).map((f) => ({ id: f.id, titulo: 'Una foto', motivo: f.error!, olvidable: false })),
  ];
  return {
    // A copy from an older version lacks what came later.
    base: { ...VACIA, ...copia?.base, ajustes: { ...VACIA.ajustes, ...copia?.base.ajustes }, casos: (copia?.base.casos ?? []).map((c) => ({ ...SIN_RESPUESTA, ...c })) },
    entregas,
    // What the server refused did not happen, so it is not shown as done.
    ops: operaciones.filter((o) => !o.error).sort((a, b) => a.creada_at.localeCompare(b.creada_at)),
    pendientes: cola.filter((x) => !x.error).length - bloqueados,
    bloqueados,
    rechazados,
  };
}

/** The real app: writes to the phone first and lets the sync take it to the server. */
export function useFuenteReal(usuario: Usuario): Fuente {
  const [movil, setMovil] = useState<Movil>(NADA);
  const [online, setOnline] = useState(navigator.onLine);
  const [atascada, setAtascada] = useState(false);

  useEffect(() => {
    let vivo = true;
    let ultima = 0;
    const cargar = async () => {
      const n = ++ultima;
      const m = await leerMovil(usuario.id);
      // Reads can overtake each other: only the newest one counts.
      if (vivo && n === ultima) setMovil(m);
    };
    void cargar();
    const callar = escuchar(() => void cargar());
    const apagar = arrancar(usuario, setAtascada);
    const red = () => setOnline(navigator.onLine);
    window.addEventListener('online', red);
    window.addEventListener('offline', red);
    return () => {
      vivo = false;
      callar();
      apagar();
      window.removeEventListener('online', red);
      window.removeEventListener('offline', red);
    };
  }, [usuario]);

  const datos = useMemo(() => derivar(movil.base, movil.entregas, movil.ops, usuario), [movil, usuario]);

  const acciones = useMemo((): Omit<Fuente, 'datos' | 'cola' | 'recordatorios'> => {
    const guardarFoto: Fuente['guardarFoto'] = async (blob, tipo, linea_id) => {
      const id = crypto.randomUUID();
      const ruta = `${usuario.cadena_id}/${usuario.tienda_id}/${id}.jpg`;
      await guardar('fotos', { id, usuario: usuario.id, ruta, blob, subida: false, error: null });
      return { id, tipo, ruta, linea_id: linea_id ?? null };
    };
    const conFoto = (foto: Blob | null) => {
      if (!foto) throw new ErrorLectura('ilegible');
      return foto;
    };
    const llamar = async (rpc: string, args: Record<string, unknown>) => {
      const { error } = await db.rpc(rpc, args);
      if (error) throw new Error(error.message);
      await refrescar(usuario).catch(() => {});
    };

    const equipo = async (body: Record<string, unknown>) => {
      const { error } = await db.functions.invoke('equipo', { body });
      if (error) throw error;
      await refrescar(usuario).catch(() => {});
    };

    return {
      demo: false,
      usuario,

      async empezar(paginas) {
        const fotos = [];
        for (const p of paginas) fotos.push({ ...(await guardarFoto(p, 'albaran')), lectura: 'pendiente' as const });
        const e: EntregaLocal = {
          id: crypto.randomUUID(),
          usuario: usuario.id,
          tienda_id: usuario.tienda_id!,
          creada_por: usuario.id,
          proveedor: '',
          numero: '',
          fecha: '',
          palets: null,
          marcada: false,
          impuestos: [],
          total: null,
          estado: fotos.length ? 'por_leer' : 'en_curso',
          iniciada_at: new Date().toISOString(),
          cerrada_at: null,
          lineas: [],
          fotos,
          rev: 1,
          revSubida: 0,
          aqui: true,
          ilegible: false,
          error: null,
        };
        await guardar('entregas', e);
        void sincronizar();
        return e.id;
      },
      async leerPaginas(id, paginas, sumar) {
        const fotos: FotoRef[] = [];
        for (const p of paginas) fotos.push(await guardarFoto(p, 'albaran'));
        await editar(id, (e) => conPaginas(e, fotos, sumar));
        void sincronizar();
      },
      async editar(id, fn) {
        await editar(id, fn);
        pronto();
      },

      guardarFoto,
      async verFoto(ref) {
        // Two records can share a photo: the file is named after the first one.
        const f = await una('fotos', ref.ruta.split('/').at(-1)!.replace('.jpg', ''));
        if (f) return URL.createObjectURL(f.blob);
        const { data } = await db.storage.from('fotos').createSignedUrl(ref.ruta, 3600);
        return data?.signedUrl ?? null;
      },

      async leerCodigo(foto, leido) {
        if (leido) return leido;
        const f = conFoto(foto);
        return (await codigoDeBarras(f).catch(() => '')) || (await leer('etiqueta', { imagen: f })).ean;
      },
      async leerEtiqueta(foto) {
        const f = conFoto(foto);
        const [ean, r] = await Promise.all([codigoDeBarras(f).catch(() => ''), leer('etiqueta', { imagen: f })]);
        return { ...r, ean: ean || r.ean };
      },
      leerNumero: async (foto) => leer('numero', { imagen: conFoto(foto) }),
      leerTermometro: async (foto) => (await leer('termometro', { imagen: conFoto(foto) })).valor,
      leerConteo: (audio, producto) => leer('conteo', { audio, producto }),
      leerRotura: (audio) => leer('rotura', { audio }),
      transcribir: async (audio) => (await leer('dictado', { audio })).texto,

      async hacer(rpc, args) {
        await guardar('operaciones', { id: crypto.randomUUID(), usuario: usuario.id, rpc, args, creada_at: new Date().toISOString(), subida: false, error: null });
        void sincronizar();
      },
      async moverCaso(c, a, extra = {}) {
        await llamar('mover_caso', { caso: c.id, a, ...extra });
        if (a === 'por_aprobar') avisarAgente();
      },
      async verHistorico({ desde, hasta, tienda_id, texto, incidencias, cuantas }) {
        const { data, error } = await db.rpc('historico', { desde, hasta, texto, en_tienda: tienda_id, solo_incidencias: incidencias, tope: cuantas });
        if (error) throw new Error(error.message);
        const filas = data as (FilaHistorico & { total: number })[];
        return { filas, total: filas[0]?.total ?? 0 };
      },
      async verDatos({ desde, hasta, tienda_id }) {
        const { data, error } = await db.rpc('datos_historico', { desde, hasta, en_tienda: tienda_id });
        if (error) throw new Error(error.message);
        return data as DatosHistorico;
      },
      verEntrega: traerEntrega,
      guardarProveedor: (p) => llamar('guardar_proveedor', { p }),
      guardarControles: (p) => llamar('guardar_controles', { p }),
      quitarControl: (control) => llamar('quitar_control', { control }),
      async traerDescarga({ paquete, desde, hasta, tienda_id, texto }) {
        const { data, error } = await db.rpc('descarga', { paquete, desde, hasta, en_tienda: tienda_id, texto });
        if (error) throw new Error(error.message);
        return data as Descarga;
      },
      bajarFoto: async (ruta) => (await db.storage.from('fotos').download(ruta)).data,
      guardarAjustes: (p) => llamar('guardar_ajustes', { p }),
      async verProveedores() {
        const { data, error } = await db.from('proveedores').select('id, nombre, email, nif, direccion').order('nombre');
        if (error) throw new Error(error.message);
        return data.map((p) => ({ id: p.id as string, nombre: p.nombre as string, correo: (p.email as string | null) ?? '', nif: p.nif as string, direccion: p.direccion as string }));
      },
      async verEquipo() {
        const { data, error } = await db.rpc('equipo');
        if (error) throw new Error(error.message);
        return data as Persona[];
      },
      darAlta: async ({ codigo, ...p }) => equipo({ accion: 'alta', ...p, huella: await huellaDe(codigo) }),
      nuevaTarjeta: async (persona, codigo) => llamar('nueva_tarjeta', { persona, resumen: await huellaDe(codigo) }),
      cambiarRol: (persona, encargado) => llamar('cambiar_rol', { persona, a: encargado ? 'encargado' : 'tienda' }),
      darBaja: (id) => equipo({ accion: 'baja', id }),
      async enlaceRespuesta(c) {
        const codigo = crearCodigo();
        const { error } = await db.rpc('crear_enlace', { caso: c.id, resumen: await huellaDe(codigo) });
        if (error) throw new Error(error.message);
        // After the #, so it never reaches the logs of the server that gives the page.
        return `${WEB}/responder#${codigo}`;
      },
      resolverRespuesta: (c, aceptar) => llamar(aceptar ? 'aceptar_respuesta' : 'insistir_caso', { caso: c.id, vista: c.respuesta!.at }),
      anularEnlaces: (c) => llamar('anular_enlaces', { caso: c.id }),
      preguntar: preguntarAlba,
      resumir: resumirAlba,
      charlas: {
        todas: () => todos('charlas', usuario.id),
        guardar: (c) => guardar('charlas', { ...c, usuario: usuario.id }),
        borrar: (id) => borrar('charlas', id),
      },
      reintentar: () => reintentar(usuario.id),
      olvidar: (id) => borrar('operaciones', id),
    };
  }, [usuario]);

  const recordatorios = useRecordatorios(datos, usuario);

  const { pendientes, bloqueados, rechazados } = movil;
  return { ...acciones, recordatorios, datos, cola: { pendientes, bloqueados, errores: rechazados.length, online, atascada, rechazados } };
}
