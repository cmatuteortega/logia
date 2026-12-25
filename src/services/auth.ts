import { EMPLEADOS, type Empleado } from '../data/fixtures';

// ---------------------------------------------------------------------------
// Login seam. No employee backend exists yet, so credentials are checked against
// the demo list in fixtures.ts, which ships inside the APK: this identifies who is
// on the dock, it does not protect anything. Swap the lookups for a real endpoint.
// ---------------------------------------------------------------------------

export type Usuario = { id: string; nombre: string; rol: string; muelle: string };

const QR_PREFIX = 'ailelog:emp:';
const STORAGE_KEY = 'ailelog.session';

/** On in `npm run dev` and in builds made with VITE_DEV_LOGIN=true; compiled out otherwise. */
export const DEV_LOGIN = import.meta.env.DEV || import.meta.env.VITE_DEV_LOGIN === 'true';

const DEV_USER: Usuario = { id: 'dev', nombre: 'Dev', rol: 'Desarrollo', muelle: 'Muelle 3' };

const toUsuario = ({ id, nombre, rol, muelle }: Empleado): Usuario => ({ id, nombre, rol, muelle });

function open(usuario: Usuario): Usuario {
  try {
    localStorage.setItem(STORAGE_KEY, usuario.id);
  } catch {
    // Storage blocked: the session just does not survive a restart.
  }
  return usuario;
}

/** Text of a scanned badge → employee, or null when the code is not one of ours. */
export function loginWithQr(text: string): Usuario | null {
  const code = text.trim();
  if (!code.startsWith(QR_PREFIX)) return null;
  const e = EMPLEADOS.find((x) => x.tarjeta === code.slice(QR_PREFIX.length));
  return e ? open(toUsuario(e)) : null;
}

export function loginWithPassword(usuario: string, password: string): Usuario | null {
  const name = usuario.trim().toLowerCase();
  const e = EMPLEADOS.find((x) => x.usuario === name && x.password === password);
  return e ? open(toUsuario(e)) : null;
}

export const loginAsDev = (): Usuario | null => (DEV_LOGIN ? open(DEV_USER) : null);

/** Session kept across restarts, so Android killing the app mid-shift does not log anyone out. */
export function restoreSession(): Usuario | null {
  try {
    const id = localStorage.getItem(STORAGE_KEY);
    if (DEV_LOGIN && id === DEV_USER.id) return DEV_USER;
    const e = EMPLEADOS.find((x) => x.id === id);
    return e ? toUsuario(e) : null;
  } catch {
    return null;
  }
}

export function logout() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was stored.
  }
}
