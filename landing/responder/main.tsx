import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Responder from './Responder';
import './responder.css';

const raiz = createRoot(document.getElementById('root')!);
const pintar = () => {
  const codigo = location.hash.slice(1);
  raiz.render(
    <StrictMode>
      <Responder key={codigo} codigo={codigo} />
    </StrictMode>,
  );
};
// Opening another claim in the same tab only changes what comes after the #.
addEventListener('hashchange', pintar);
pintar();
