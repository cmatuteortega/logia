import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { loadDesignSystem } from './ds';
import Raiz from './Raiz';

// The splash theme resets the configured bar style, leaving white icons on white.
if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {});

loadDesignSystem().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Raiz />
    </StrictMode>,
  );
});
