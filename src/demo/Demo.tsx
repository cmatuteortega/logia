import Dock from '../Dock';
import { ContextoFuente } from '../datos/fuente';
import type { Usuario } from '../datos/tipos';
import { useFuenteDemo } from './useFuenteDemo';

const Franja = ({ onSalir }: { onSalir: () => void }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 36,
      flexShrink: 0,
      background: 'var(--accent)',
      color: 'var(--accent-foreground)',
      font: '500 13px/1.2 var(--font-sans)',
    }}
  >
    Demostración con datos de ejemplo
    <button type="button" onClick={onSalir} style={{ height: 36, padding: '0 8px', border: 0, background: 'transparent', font: 'inherit', fontWeight: 600, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}>
      Salir
    </button>
  </div>
);

export default function Demo({ usuario, onLogout }: { usuario: Usuario; onLogout: () => void }) {
  return (
    <ContextoFuente.Provider value={useFuenteDemo(usuario)}>
      <Dock onLogout={onLogout} franja={<Franja onSalir={onLogout} />} />
    </ContextoFuente.Provider>
  );
}
