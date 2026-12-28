import { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Fuente } from '../datos/fuente';
import { recordatoriosDe, type Recordatorio } from '../datos/logica';
import type { Datos, Usuario } from '../datos/tipos';

// The phone reminds by itself, with what it knew the last time the app was open. Nothing goes
// through a messaging service, and it works without coverage.

const HORA_KEY = 'logia.recordatorios';
/** A sync changes the data several times in a row. */
const CALMA_MS = 3000;

const guardada = (): number | null => {
  const h = Number(localStorage.getItem(HORA_KEY) ?? NaN);
  return Number.isInteger(h) && h >= 0 && h < 24 ? h : null;
};

/** One change at a time: cancelling and scheduling must not cross. */
let turno: Promise<unknown> = Promise.resolve();
const enOrden = (fn: () => Promise<unknown>) => (turno = turno.then(fn).catch((e) => console.error('reminders', e)));

const programar = (rs: Recordatorio[]) =>
  enOrden(async () => {
    await LocalNotifications.cancelAll();
    if (rs.length)
      await LocalNotifications.schedule({
        // A few minutes late is fine, and exact alarms need a permission of their own.
        notifications: rs.map((r) => ({ id: r.id, title: r.titulo, body: r.texto, extra: { ir: r.ir }, isExactNotification: false, schedule: { at: r.at, allowWhileIdle: true } })),
      });
  });

export function useRecordatorios(datos: Datos, usuario: Usuario): Fuente['recordatorios'] {
  const puede = Capacitor.isNativePlatform();
  const [hora, setHora] = useState(puede ? guardada : null);
  const [tocado, setTocado] = useState<Recordatorio['ir'] | null>(null);

  useEffect(() => {
    if (!puede) return;
    const oyente = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) =>
      setTocado((notification.extra as { ir?: Recordatorio['ir'] } | undefined)?.ir ?? 'inicio'));
    return () => {
      void oyente.then((o) => o.remove());
      // The next person on this phone must not get the reminders of this one.
      void programar([]);
    };
  }, [puede, usuario.id]);

  useEffect(() => {
    if (!puede) return;
    const id = window.setTimeout(() => void programar(hora === null ? [] : recordatoriosDe(datos, usuario, hora)), CALMA_MS);
    return () => window.clearTimeout(id);
  }, [puede, datos, usuario, hora]);

  return useMemo(
    () =>
      puede
        ? {
            hora,
            async poner(h) {
              if (h !== null && (await LocalNotifications.requestPermissions()).display !== 'granted') return false;
              if (h === null) localStorage.removeItem(HORA_KEY);
              else localStorage.setItem(HORA_KEY, String(h));
              setHora(h);
              return true;
            },
            tocado,
            atender: () => setTocado(null),
          }
        : null,
    [puede, hora, tocado],
  );
}
