import { useState } from 'react';
import Camera from './Camera';
import Header from '../components/Header';
import { IconBuscar, IconEtiqueta, IconRecepcionar } from '../components/icons';
import { ActionRow, Aviso, Body, Button, Campo, Footer, Foto } from '../components/ui';
import { useFuente } from '../datos/fuente';
import type { FotoRef } from '../datos/tipos';

type Props = {
  ean: string;
  onBack: () => void;
  onCrear: (nombre: string, foto: FotoRef | null) => void;
  onUnir: () => void;
  onRepetir: () => void;
};

export default function SinFicha({ ean, onBack, onCrear, onUnir, onRepetir }: Props) {
  const fuente = useFuente();
  const [camara, setCamara] = useState(false);
  const [ficha, setFicha] = useState<{ nombre: string; foto: FotoRef | null; estado: 'leyendo' | 'leida' | 'sin_leer' } | null>(null);

  const leer = async (b: Blob | null) => {
    setCamara(false);
    const foto = b && fuente.usuario.tienda_id ? await fuente.guardarFoto(b, 'ficha') : null;
    setFicha({ nombre: '', foto, estado: 'leyendo' });
    const nombre = await fuente.leerEtiqueta(b).then((r) => r.nombre, () => '');
    setFicha((f) => f && { ...f, nombre: f.nombre || nombre, estado: nombre ? 'leida' : 'sin_leer' });
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={ficha ? 'Ficha nueva' : 'Producto sin ficha'} />
      <Body gap={ficha ? 18 : 10}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0 10px' }}>
          <div style={{ font: '600 24px/1.2 var(--font-mono)', color: 'var(--foreground)' }}>{ean}</div>
          <div style={{ font: '400 15px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            Este EAN no ha pasado todavía por ninguna recepción.
          </div>
        </div>
        {ficha ? (
          <>
            {ficha.foto && <Foto foto={ficha.foto} alt="Etiqueta del producto" size={120} />}
            {ficha.estado !== 'leida' && (
              <Aviso titulo={ficha.estado === 'leyendo' ? 'Leyendo la etiqueta…' : 'No se ha podido leer el nombre'}>
                {ficha.estado === 'sin_leer' && 'Escríbelo tú; la foto se guarda con la ficha.'}
              </Aviso>
            )}
            <Campo label="Nombre del producto" value={ficha.nombre} onChange={(nombre) => setFicha({ ...ficha, nombre })} />
          </>
        ) : (
          <>
            <ActionRow
              primary
              onClick={() => setCamara(true)}
              icon={<IconRecepcionar size={28} />}
              title="Leer la etiqueta"
              desc="Crea la ficha con una foto"
            />
            <ActionRow onClick={onUnir} icon={<IconBuscar size={28} />} title="Buscar por nombre" desc="Une este EAN a un producto" />
            <ActionRow onClick={onRepetir} icon={<IconEtiqueta size={28} />} title="Escanear otra vez" desc="Por si se ha leído mal" />
          </>
        )}
      </Body>
      {ficha && (
        <Footer>
          <Button onClick={() => onCrear(ficha.nombre.trim(), ficha.foto)} disabled={!ficha.nombre.trim()} style={{ flex: 1 }}>
            Crear la ficha
          </Button>
        </Footer>
      )}
      {camara && <Camera mode="ficha" title="Etiqueta del producto" subtitle="Ficha nueva" onBack={() => setCamara(false)} onShoot={(b) => void leer(b)} />}
    </div>
  );
}
