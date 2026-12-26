import Header from '../components/Header';
import { IconConductor, IconEtiqueta } from '../components/icons';
import { ActionRow, Body } from '../components/ui';

export default function RoturaOrigen({
  onBack,
  onEan,
  onAlbaran,
}: {
  onBack: () => void;
  onEan: () => void;
  onAlbaran: () => void;
}) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Registrar rotura" sub="¿De dónde sale la rotura?" />
      <Body gap={10}>
        <ActionRow
          onClick={onEan}
          icon={<IconEtiqueta size={28} />}
          title="Producto en balda"
          desc="Escanea el EAN. Imputa: almacén"
        />
        <ActionRow
          onClick={onAlbaran}
          icon={<IconConductor size={28} />}
          title="Del conductor"
          desc="Albarán. Imputa: transportista"
        />
      </Body>
    </div>
  );
}
