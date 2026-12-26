import Header from '../components/Header';
import { Body, Button, Cifras, Dato, Footer, Foto, ListRow, Vacio } from '../components/ui';
import { cantidad } from '../../supabase/functions/_shared/reglas';
import { diaTexto, hora, IMPUTA } from '../datos/logica';
import type { Datos, Rotura as TRotura } from '../datos/tipos';

export const ESTADO_ROTURA: Record<TRotura['estado'], string> = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' };

type Props = {
  datos: Datos;
  rotura: TRotura;
  onBack: () => void;
  onProducto: (id: string) => void;
  onRecepcion: (id: string) => void;
  /** Only for whoever approves them. */
  onDecidir?: (aprobar: boolean) => void;
};

export default function Rotura({ datos, rotura: r, onBack, onProducto, onRecepcion, onDecidir }: Props) {
  const entrega = datos.entregas.find((e) => e.id === r.entrega_id);
  const { producto_id } = r;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Rotura" sub={`${diaTexto(r.ocurrida_at)} ${hora(r.ocurrida_at)} · ${datos.personas[r.creada_por] ?? 'la tienda'}`} />
      <Body>
        <ListRow onClick={producto_id ? () => onProducto(producto_id) : undefined} title={r.nombre} sub={r.motivo} last={!entrega} />
        {entrega && <ListRow onClick={() => onRecepcion(entrega.id)} title={entrega.proveedor} sub={entrega.numero || 'Sin número'} last />}
        <Cifras items={[{ label: 'Cajas', value: cantidad(r.cajas) }]} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Dato label="Imputa">{IMPUTA[r.origen]}</Dato>
          <Dato label="Estado">{ESTADO_ROTURA[r.estado]}</Dato>
        </div>
        {r.observaciones && <Dato label="Observaciones">{r.observaciones}</Dato>}
        {r.fotos.length ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {r.fotos.map((f) => (
              <Foto key={f.id} foto={f} alt="Foto de la rotura" size={160} />
            ))}
          </div>
        ) : (
          <Vacio>Sin fotos.</Vacio>
        )}
      </Body>
      {onDecidir && r.estado === 'pendiente' && (
        <Footer>
          <Button onClick={() => onDecidir(false)} variant="dangerOutline">
            Rechazar
          </Button>
          <Button onClick={() => onDecidir(true)} style={{ flex: 1 }}>
            Aprobar
          </Button>
        </Footer>
      )}
    </div>
  );
}
