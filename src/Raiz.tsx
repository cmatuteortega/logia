import { lazy, Suspense, useState } from 'react';
import AppReal from './real/AppReal';

// The prototype with sample data. Loaded apart from the real app and sharing no state
// with it, so nothing invented can end up in someone's delivery.
const Demo = lazy(() => import('./App'));

export default function Raiz() {
  const [demo, setDemo] = useState(false);
  return demo ? (
    <Suspense>
      <Demo />
    </Suspense>
  ) : (
    <AppReal onDemo={() => setDemo(true)} />
  );
}
