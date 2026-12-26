import type { Usuario } from '../datos/tipos';
import { EMPLEADOS, type Empleado } from './ejemplo';

// Demo sign-in, checked against the list that ships in the APK. It protects nothing.

const QR_PREFIX = 'ailelog:emp:';
const STORAGE_KEY = 'ailelog.session';

const aUsuario = ({ usuario: _u, password: _p, tarjeta: _t, ...e }: Empleado): Usuario => e;

/** Whoever sees everything: the one the "see the demo" button signs in. */
export const INVITADO = aUsuario(EMPLEADOS[1]);

export const demoConTarjeta = (texto: string): Usuario | null => {
  const t = texto.trim();
  const e = t.startsWith(QR_PREFIX) && EMPLEADOS.find((x) => x.tarjeta === t.slice(QR_PREFIX.length));
  return e ? aUsuario(e) : null;
};

export function demoConClave(usuario: string, password: string): Usuario {
  const e = EMPLEADOS.find((x) => x.usuario === usuario.trim().toLowerCase() && x.password === password);
  if (!e) throw new Error('Usuario o contraseña incorrectos.');
  return aUsuario(e);
}

/** Kept across restarts only when this build has nothing but the demo. */
export function recordarDemo(u: Usuario | null) {
  try {
    if (u) localStorage.setItem(STORAGE_KEY, u.id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the session just does not survive a restart.
  }
}

export function demoGuardada(): Usuario | null {
  try {
    const e = EMPLEADOS.find((x) => x.id === localStorage.getItem(STORAGE_KEY));
    return e ? aUsuario(e) : null;
  } catch {
    return null;
  }
}
