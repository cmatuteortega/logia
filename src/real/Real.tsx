import Dock from '../Dock';
import { ContextoFuente } from '../datos/fuente';
import type { Usuario } from '../datos/tipos';
import { useFuenteReal } from './useFuenteReal';

export default function Real({ usuario, onLogout }: { usuario: Usuario; onLogout: (sinEnviar: number) => void }) {
  return (
    <ContextoFuente.Provider value={useFuenteReal(usuario)}>
      <Dock onLogout={onLogout} />
    </ContextoFuente.Provider>
  );
}
