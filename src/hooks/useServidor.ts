import { useCallback, useEffect, useRef, useState } from 'react';

/** What is only looked at with coverage and is not kept on the phone. Null while it comes. */
export function useServidor<T>(traer: () => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [fallo, setFallo] = useState(false);
  const fn = useRef(traer);
  const vivo = useRef(true);
  useEffect(() => {
    fn.current = traer;
  });

  const recargar = useCallback(async () => {
    setFallo(false);
    try {
      const d = await fn.current();
      if (vivo.current) setDatos(d);
    } catch {
      if (vivo.current) setFallo(true);
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    void recargar();
    return () => {
      vivo.current = false;
    };
  }, [recargar]);

  return { datos, fallo, recargar };
}
