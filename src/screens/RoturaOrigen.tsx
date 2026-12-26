import Header from '../components/Header';
import { IconConductor, IconEtiqueta } from '../components/icons';
import { ActionRow, Body, Estado, ListRow, SectionTitle, Vacio } from '../components/ui';
import { cajasN, diaTexto } from '../datos/logica';
import type { Rotura } from '../datos/tipos';
import { ESTADO_ROTURA } from './Rotura';

export default function RoturaOrigen({
  roturas,
  registrar,
  onBack,
  onEan,
  onAlbaran,
  onRotura,
}: {
  roturas: Rotura[];
  /** Off for whoever only approves them. */
  registrar: boolean;
  onBack: () => void;
  onEan: () => void;
  onAlbaran: () => void;
  onRotura: (id: string) => void;
}) {
  // The ones waiting for a decision first; the rest by date.
  const lista = [...roturas].sort((a, b) => Number(b.estado === 'pendiente') - Number(a.estado === 'pendiente')).slice(0, 30);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={registrar ? 'Registrar rotura' : 'Roturas'} sub={registrar && '¿De dónde sale la rotura?'} />
      <Body gap={10}>
        {registrar && <>
        <ActionRow
          onClick={onEan}
          icon={<IconEtiqueta size={28} />}
          title="Producto en balda"
          desc="Rotura o merma. Imputa: almacén"
        />
        <ActionRow
          onClick={onAlbaran}
          icon={<IconConductor size={28} />}
          title="Del conductor"
          desc="Albarán. Imputa: transportista"
        />
        </>}
        <div style={{ marginTop: registrar ? 10 : 0 }}>
          {registrar && <SectionTitle>Últimas roturas</SectionTitle>}
          {lista.map((r, i) => (
            <ListRow
              key={r.id}
              onClick={() => onRotura(r.id)}
              title={r.nombre}
              sub={`${r.motivo} · ${diaTexto(r.ocurrida_at)}`}
              right={
                <Estado tono={r.estado === 'pendiente' ? 'neutro' : 'apagado'} meta={cajasN(r.cajas)}>
                  {ESTADO_ROTURA[r.estado]}
                </Estado>
              }
              last={i === lista.length - 1}
            />
          ))}
          {!lista.length && <Vacio>No hay ninguna registrada.</Vacio>}
        </div>
      </Body>
    </div>
  );
}
