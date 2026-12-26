import { useState } from 'react';
import Header from '../components/Header';
import { IconAlbaran, IconBuscar, IconEtiqueta, IconProducto, IconSinFicha } from '../components/icons';
import { Body, Button, Estado, ListRow, Marca, RADIUS, SectionTitle, Vacio } from '../components/ui';
import { diaTexto, estadoEntrega } from '../datos/logica';
import type { Datos } from '../datos/tipos';
import { useCamera } from '../hooks/useCamera';

type Props = {
  datos: Datos;
  /** Barcode waiting for a product: the search then only offers products to link it to. */
  unir?: string;
  leyendo: boolean;
  onBack: () => void;
  onLeer: (photo: Blob | null) => void;
  onProducto: (id: string) => void;
  onRecepcion: (id: string) => void;
  onSinFicha: (ean: string) => void;
};

const plano = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const EAN = /^\d{8,14}$/;

const corner = (v: 'top' | 'bottom', h: 'left' | 'right') => ({
  position: 'absolute' as const,
  [h]: 0,
  [v]: 0,
  width: 28,
  height: 28,
  [`border${h === 'left' ? 'Left' : 'Right'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}${h === 'left' ? 'Left' : 'Right'}Radius`]: RADIUS,
});

function Visor({ leyendo, onLeer }: { leyendo: boolean; onLeer: (photo: Blob | null) => void }) {
  const cam = useCamera(true);
  return (
    <div
      style={{
        position: 'relative',
        height: 248,
        borderRadius: RADIUS,
        overflow: 'hidden',
        background: '#14100c',
        color: '#fff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '26px 16px 16px',
        boxSizing: 'border-box',
      }}
    >
      <video
        ref={cam.videoRef}
        playsInline
        muted
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: cam.ready ? 'block' : 'none',
        }}
      />
      <div
        style={{
          position: 'relative',
          width: 250,
          maxWidth: '86%',
          height: 124,
          borderRadius: RADIUS,
          boxShadow: '0 0 0 9999px rgba(0,0,0,.36)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'rgba(255,255,255,.7)',
        }}
      >
        {!cam.ready && <IconEtiqueta size={56} strokeWidth={1.25} />}
        <div style={corner('top', 'left')} />
        <div style={corner('top', 'right')} />
        <div style={corner('bottom', 'left')} />
        <div style={corner('bottom', 'right')} />
      </div>
      <Button
        onClick={() => void cam.capture().then(onLeer)}
        disabled={leyendo}
        variant="onDark"
        icon={<IconEtiqueta size={22} />}
        style={{ position: 'relative', height: 48, background: 'rgba(60,54,48,.92)' }}
      >
        {leyendo ? 'Leyendo el código…' : 'Leer código de barras'}
      </Button>
    </div>
  );
}

export default function Buscar({ datos, unir, leyendo, onBack, onLeer, onProducto, onRecepcion, onSinFicha }: Props) {
  const [texto, setTexto] = useState('');
  const q = plano(texto.trim());

  const productos = q
    ? datos.productos.filter((p) => plano(p.nombre).includes(q) || p.eans.some((e) => e.includes(q)))
    : unir
      ? datos.productos
      : datos.productos.filter((p) => p.visto).sort((a, b) => b.visto!.at.localeCompare(a.visto!.at)).slice(0, 4);
  const recepciones = unir
    ? []
    : q
      ? datos.entregas.filter((e) => plano(e.numero).includes(q) || plano(e.proveedor).includes(q))
      : datos.entregas.slice(0, 2);
  const sinFicha = !unir && EAN.test(q) && !productos.length ? q : null;
  const vacio = !productos.length && !recepciones.length && !sinFicha;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={unir ? 'Unir a un producto' : 'Buscar'} sub={unir && `EAN ${unir}`} />
      <Body gap={14}>
        {!unir && <Visor leyendo={leyendo} onLeer={onLeer} />}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            height: 56,
            boxSizing: 'border-box',
            padding: '0 16px',
            border: '1px solid var(--border)',
            borderRadius: RADIUS,
            background: 'var(--card)',
            color: 'var(--muted-foreground)',
          }}
        >
          <IconBuscar size={22} />
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Buscar"
            placeholder={unir ? 'Nombre del producto' : 'EAN, producto, albarán o proveedor'}
            autoComplete="off"
            style={{
              flex: 1,
              minWidth: 0,
              border: 0,
              outline: 0,
              background: 'transparent',
              font: '400 15px/1.2 var(--font-sans)',
              color: 'var(--foreground)',
            }}
          />
        </label>

        <div>
          <SectionTitle>{q ? 'Resultados' : unir ? 'Productos' : 'Lo último que ha entrado'}</SectionTitle>
          {productos.map((p) => (
            <ListRow
              key={p.id}
              onClick={() => onProducto(p.id)}
              lead={
                <Marca>
                  <IconProducto />
                </Marca>
              }
              title={p.nombre}
              sub={p.eans[0] ? `EAN ${p.eans[0]}` : 'Sin EAN'}
            />
          ))}
          {recepciones.map((r) => {
            const e = estadoEntrega(r, datos);
            return (
              <ListRow
                key={r.id}
                onClick={() => onRecepcion(r.id)}
                lead={
                  <Marca>
                    <IconAlbaran />
                  </Marca>
                }
                title={r.numero || 'Sin número'}
                sub={`${r.proveedor || 'Proveedor sin nombre'} · ${diaTexto(r.iniciada_at)}`}
                right={<Estado tono={e.tono}>{e.texto}</Estado>}
              />
            );
          })}
          {sinFicha && (
            <ListRow
              onClick={() => onSinFicha(sinFicha)}
              lead={
                <Marca color="var(--muted-foreground)">
                  <IconSinFicha />
                </Marca>
              }
              title={sinFicha}
              sub="Sin ficha"
              last
            />
          )}
          {vacio && (
            <Vacio>{q ? `No hay nada con «${texto.trim()}».` : 'Todavía no hay ningún producto.'}</Vacio>
          )}
        </div>
      </Body>
    </div>
  );
}
