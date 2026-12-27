import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { loadDesignSystem } from './ds';
import App from './App';
import { escucharAtras } from './hooks/useAtras';

// The splash theme resets the configured bar style, leaving white icons on white.
if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {});

escucharAtras();

loadDesignSystem().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
