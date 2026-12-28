import { lazy, Suspense, useEffect, useState } from 'react';
import Shell from './components/Shell';
import { Toast } from './components/overlays';
import Login, { type Acceso } from './screens/Login';
import { cosasN } from './datos/logica';
import type { Usuario } from './datos/tipos';
import Real from './real/Real';
import { CONFIGURADA, db, entrarConClave, entrarConTarjeta, leerPerfil, salir, usuarioGuardado } from './real/supabase';

// Sample data travels in its own file: the real app never loads it.
const Demo = lazy(() => import('./demo/Demo'));
const muestra = () => import('./demo/acceso');

const ACCESO: Acceso = CONFIGURADA
  ? { qr: entrarConTarjeta, clave: entrarConClave, campo: 'Correo' }
  : {
      qr: async (t) => (await muestra()).demoConTarjeta(t),
      clave: async (u, p) => (await muestra()).demoConClave(u, p),
      campo: 'Usuario',
    };

type Sesion = { usuario: Usuario; demo: boolean };

/** Session gate. Logging out unmounts everything, so nothing on screen carries over to the
 *  next employee; what is waiting to be sent stays on the phone. */
export default function App() {
  const [sesion, setSesion] = useState<Sesion | null>(() => {
    const usuario = CONFIGURADA ? usuarioGuardado() : null;
    return usuario && { usuario, demo: false };
  });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!CONFIGURADA) {
      void muestra().then((m) => {
        const usuario = m.demoGuardada();
        if (usuario) setSesion((s) => s ?? { usuario, demo: true });
      });
      return;
    }
    // Only a real sign-out ends the session; being offline with an expired token does not.
    const { data } = db.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_OUT') setSesion((s) => (s?.demo ? s : null));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // The office may have changed what this person does since they signed in.
  const id = sesion && !sesion.demo ? sesion.usuario.id : null;
  useEffect(() => {
    if (!id) return;
    const mirar = () => {
      if (document.visibilityState !== 'visible') return;
      void leerPerfil(id).then((u) => u && setSesion((s) => (s?.usuario.id === id && JSON.stringify(s.usuario) !== JSON.stringify(u) ? { ...s, usuario: u } : s)), () => {});
    };
    mirar();
    document.addEventListener('visibilitychange', mirar);
    return () => document.removeEventListener('visibilitychange', mirar);
  }, [id]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [notice]);

  const entrar = (s: Sesion) => {
    setNotice(null);
    setSesion(s);
  };

  if (sesion?.demo) {
    return (
      <Suspense>
        <Demo
          usuario={sesion.usuario}
          onLogout={() => {
            void muestra().then((m) => m.recordarDemo(null));
            setSesion(null);
          }}
        />
      </Suspense>
    );
  }
  if (sesion) {
    return (
      <Real
        key={sesion.usuario.id}
        usuario={sesion.usuario}
        onLogout={(n) => {
          void salir();
          setSesion(null);
          setNotice(n ? `Sesión cerrada · ${cosasN(n)} por enviar cuando vuelvas a entrar en este móvil` : 'Sesión cerrada');
        }}
      />
    );
  }
  return (
    <Shell>
      <Login
        acceso={ACCESO}
        onLogin={(usuario) => {
          if (!CONFIGURADA) void muestra().then((m) => m.recordarDemo(usuario));
          entrar({ usuario, demo: !CONFIGURADA });
        }}
        onDemo={() => void muestra().then((m) => entrar({ usuario: m.INVITADO, demo: true }))}
      />
      {notice && <Toast message={notice} />}
    </Shell>
  );
}
