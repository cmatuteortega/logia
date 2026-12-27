import { useEffect, useRef } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/** What can be gone back from right now, the topmost last. */
const pila: { current: (() => void) | undefined }[] = [];

/** Android's back button and gesture do the same as the "Volver" on screen. Leave `fn` out
 *  while there is nothing to go back from. */
export function useAtras(fn: (() => void) | undefined) {
  const ref = useRef(fn);
  const activo = !!fn;
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!activo) return;
    pila.push(ref);
    return () => void pila.splice(pila.indexOf(ref), 1);
  }, [activo]);
}

/** On the first screen the app goes to the background, where it keeps what was on screen. */
export function escucharAtras() {
  if (!Capacitor.isNativePlatform()) return;
  void App.addListener('backButton', () => {
    const volver = pila.at(-1)?.current;
    if (volver) volver();
    else void App.minimizeApp();
  });
}
