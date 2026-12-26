import Header from '../components/Header';
import { IconBuscar, IconEtiqueta, IconRecepcionar } from '../components/icons';
import { ActionRow, Body } from '../components/ui';

type Props = {
  ean: string;
  onBack: () => void;
  onEtiqueta: () => void;
  onUnir: () => void;
  onRepetir: () => void;
};

export default function SinFicha({ ean, onBack, onEtiqueta, onUnir, onRepetir }: Props) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Producto sin ficha" />
      <Body gap={10}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0 10px' }}>
          <div style={{ font: '600 24px/1.2 var(--font-mono)', color: 'var(--foreground)' }}>{ean}</div>
          <div style={{ font: '400 15px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            Este EAN no ha pasado todavía por ninguna recepción.
          </div>
        </div>
        <ActionRow
          primary
          onClick={onEtiqueta}
          icon={<IconRecepcionar size={28} />}
          title="Leer la etiqueta"
          desc="Crea la ficha con una foto"
        />
        <ActionRow
          onClick={onUnir}
          icon={<IconBuscar size={28} />}
          title="Buscar por nombre"
          desc="Une este EAN a un producto"
        />
        <ActionRow
          onClick={onRepetir}
          icon={<IconEtiqueta size={28} />}
          title="Escanear otra vez"
          desc="Por si se ha leído mal"
        />
      </Body>
    </div>
  );
}
