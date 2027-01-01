import { useState } from 'react';
import Header from '../components/Header';
import { Aviso, Body, Button, Campo, Estado, Footer, LinkButton, ListRow, Nota, Vacio } from '../components/ui';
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
      <Ficha
        proveedor={abierto}
        onBack={() => setAbierto(null)}
        onHecho={() => {
          setAbierto(null);
          void recargar();
          onHecho('Proveedor guardado');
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
                sub={[p.correo, p.nif].filter(Boolean).join(' · ') || undefined}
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

function Ficha({ proveedor, onBack, onHecho }: { proveedor: Proveedor; onBack: () => void; onHecho: () => void }) {
  const { guardarProveedor } = useFuente();
  const [p, setP] = useState(proveedor);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const limpio = { id: p.id, correo: p.correo.trim(), nif: p.nif.trim().toUpperCase(), direccion: p.direccion.trim() };
  const igual = limpio.correo === proveedor.correo && limpio.nif === proveedor.nif && limpio.direccion === proveedor.direccion;

  const guardar = async () => {
    setGuardando(true);
    setFallo(false);
    try {
      await guardarProveedor(limpio);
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
        <Campo label="Correo del proveedor" type="email" inputMode="email" value={p.correo} onChange={(correo) => setP({ ...p, correo })} />
        <Campo label="NIF" value={p.nif} onChange={(t) => setP({ ...p, nif: t.slice(0, 20) })} />
        <Campo label="Dirección" value={p.direccion} onChange={(t) => setP({ ...p, direccion: t.slice(0, 200) })} />
        <Nota>El NIF sale en el Excel de la gestoría. La dirección, en lo que se descarga para una inspección: hace falta para la carne, el pescado, los huevos y los lácteos.</Nota>
        {fallo && <Aviso tono="alerta" titulo="No se ha podido guardar">Comprueba la conexión y vuelve a intentarlo.</Aviso>}
      </Body>
      <Footer>
        <Button onClick={() => void guardar()} disabled={guardando || igual || !valido(limpio.correo)} style={{ flex: 1 }}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </Footer>
    </div>
  );
}
