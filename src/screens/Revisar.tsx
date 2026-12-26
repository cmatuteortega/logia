import Header from '../components/Header';
import { IconCaducidades, IconCantidades } from '../components/icons';
import { Body, Estado, ListRow, Segmented, TONO } from '../components/ui';
import { REV_CADUCIDADES } from '../data/fixtures';
import { diferencias, nombreProducto, porRevisar, type Datos, type Diferencia } from '../data/demo';

export type RevKind = 'cant' | 'cad';

type Props = {
  datos: Datos;
  kind: RevKind;
  onKind: (k: RevKind) => void;
  onBack: () => void;
  onDiferencia: (d: Diferencia) => void;
  onRecepcion: (albaran: string) => void;
  onProducto: (id: string) => void;
};

const signo = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export default function Revisar({ datos, kind, onKind, onBack, onDiferencia, onRecepcion, onProducto }: Props) {
  const cantidades = diferencias(datos).map((d) => {
    const abierta = porRevisar(d.linea);
    return {
      id: d.recepcion.albaran + d.linea.producto,
      marca: signo(d.linea.real - d.linea.esperado),
      nombre: nombreProducto(datos, d.linea.producto),
      sub: (
        <>
          {d.recepcion.proveedor} · {d.linea.real} de {d.linea.esperado}
          <br />
          {d.recepcion.albaran}
        </>
      ),
      estado: abierta ? 'Sin revisar' : 'Revisada',
      tono: abierta ? ('alerta' as const) : ('apagado' as const),
      abrir: () => (abierta ? onDiferencia(d) : onRecepcion(d.recepcion.albaran)),
    };
  });
  const caducidades = REV_CADUCIDADES.map((r) => ({
    id: r.producto,
    marca: r.marca,
    nombre: nombreProducto(datos, r.producto),
    sub: r.detalle,
    estado: r.estado,
    tono: r.tono,
    abrir: () => onProducto(r.producto),
  }));
  const items = kind === 'cad' ? caducidades : cantidades;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Revisar" />
      <Body gap={8}>
        <Segmented
          label="Qué revisar"
          value={kind}
          onChange={onKind}
          options={[
            {
              value: 'cant',
              label: 'Cantidades',
              count: cantidades.filter((c) => c.tono === 'alerta').length,
              icon: <IconCantidades size={20} />,
            },
            { value: 'cad', label: 'Caducidades', count: caducidades.length, icon: <IconCaducidades size={20} /> },
          ]}
        />
        <div>
          {items.map((r, i) => (
            <ListRow
              key={r.id}
              onClick={r.abrir}
              lead={
                <span style={{ width: 42, flexShrink: 0, font: '600 18px/1.2 var(--font-mono)', color: TONO[r.tono] }}>
                  {r.marca}
                </span>
              }
              title={r.nombre}
              sub={r.sub}
              right={<Estado tono={r.tono}>{r.estado}</Estado>}
              last={i === items.length - 1}
            />
          ))}
        </div>
      </Body>
    </div>
  );
}
