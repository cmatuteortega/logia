import { useState } from 'react';
import Header from '../components/Header';
import { Aviso, Body, Button, Campo, Estado, Footer, LinkButton, ListRow, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import type { Proveedor } from '../datos/tipos';
import { useServidor } from '../hooks/useServidor';

/** Empty is fine: it is then asked for when the claim is sent. */
const valido = (t: string) => !t || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);

export default function Proveedores({ onBack, onHecho }: { onBack: () => void; onHecho: (msg: string) => void }) {
  const { verProveedores } = useFuente();
  const { datos: lista, fallo, recargar } = useServidor(verProveedores);
  const [abierto, setAbierto] = useState<Proveedor | null>(null);

  if (abierto)
    return (
      <Correo
        proveedor={abierto}
        onBack={() => setAbierto(null)}
        onHecho={() => {
          setAbierto(null);
          void recargar();
          onHecho('Correo guardado');
        }}
      />
    );
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Proveedores" sub="Aparecen solos al recibir su primera entrega" />
      <Body>
        {fallo && <Aviso titulo="No se han podido traer" accion={<LinkButton onClick={() => void recargar()}>Reintentar</LinkButton>}>Hace falta conexión.</Aviso>}
        {!lista && !fallo && <Vacio>Buscando…</Vacio>}
        {lista && (
          <div>
            {lista.map((p, i) => (
              <ListRow
                key={p.id}
                title={p.nombre}
                sub={p.correo || undefined}
                right={!p.correo && <Estado tono="alerta">Sin correo</Estado>}
                onClick={() => setAbierto(p)}
                last={i === lista.length - 1}
              />
            ))}
            {!lista.length && <Vacio>Todavía no ha venido ningún proveedor.</Vacio>}
          </div>
        )}
      </Body>
    </div>
  );
}

function Correo({ proveedor, onBack, onHecho }: { proveedor: Proveedor; onBack: () => void; onHecho: () => void }) {
  const { guardarCorreo } = useFuente();
  const [correo, setCorreo] = useState(proveedor.correo);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const limpio = correo.trim();

  const guardar = async () => {
    setGuardando(true);
    setFallo(false);
    try {
      await guardarCorreo(proveedor.id, limpio);
      return onHecho();
    } catch {
      setFallo(true);
    }
    setGuardando(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={proveedor.nombre} sub="Las reclamaciones salen con este correo puesto" />
      <Body>
        <Campo label="Correo del proveedor" type="email" inputMode="email" value={correo} onChange={setCorreo} />
        {fallo && <Aviso tono="alerta" titulo="No se ha podido guardar">Comprueba la conexión y vuelve a intentarlo.</Aviso>}
      </Body>
      <Footer>
        <Button onClick={() => void guardar()} disabled={guardando || limpio === proveedor.correo || !valido(limpio)} style={{ flex: 1 }}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </Footer>
    </div>
  );
}
