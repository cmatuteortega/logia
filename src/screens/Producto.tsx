import { useState } from 'react';
import Header from '../components/Header';
import { IconRecepciones, IconRevisar, IconRotura, IconWarning } from '../components/icons';
import { Body, Button, Dato, Estado, Footer, Foto, ListRow, RADIUS, Segmented } from '../components/ui';
import { cajasN } from '../data/fixtures';
import {
  diaTexto,
  entradasDe,
  estadoLinea,
  porRevisar,
  textoDiferencia,
  type Datos,
  type Diferencia,
  type Producto as TProducto,
} from '../data/demo';

type Props = {
  datos: Datos;
  producto: TProducto;
  onBack: () => void;
  onRecepcion: (albaran: string) => void;
  onDiferencia: (d: Diferencia) => void;
  onRecuento: () => void;
  onRotura: () => void;
};

const Vacio = ({ children }: { children: string }) => (
  <div style={{ padding: '14px 0', font: '400 15px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>
    {children}
  </div>
);

export default function Producto({ datos, producto, onBack, onRecepcion, onDiferencia, onRecuento, onRotura }: Props) {
  const [tab, setTab] = useState<'rec' | 'rot'>('rec');
  const entradas = entradasDe(datos, producto.id);
  const roturas = datos.roturas.filter((r) => r.producto === producto.id);
  const pendientes = entradas.filter((e) => porRevisar(e.linea));

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Producto" />
      <Body gap={16}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <Foto src={producto.foto ?? null} alt="Etiqueta del producto" size={72} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <h2 style={{ margin: 0, font: '600 18px/1.2 var(--font-heading)', color: 'var(--foreground)' }}>
              {producto.nombre}
            </h2>
            <div style={{ font: '400 13px/1.35 var(--font-sans)', color: 'var(--muted-foreground)' }}>
              {producto.ean ? `EAN ${producto.ean}` : 'Sin EAN'}
              {producto.otrosEan?.map((e) => ` · ${e}`)}
              <br />
              {producto.formato}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Dato label={producto.recontado ? 'Recontado hoy' : 'Según la app'}>{cajasN(producto.cajas)}</Dato>
          <Dato label="Próxima caducidad">
            {producto.cad ? `${producto.cad}${producto.lote ? ` · ${producto.lote}` : ''}` : 'Sin leer'}
          </Dato>
        </div>

        {pendientes.map((e) => (
          <button
            key={e.recepcion.albaran}
            type="button"
            onClick={() => onDiferencia(e)}
            className="press"
            style={{
              border: 0,
              padding: '12px 14px',
              borderRadius: RADIUS,
              background: 'var(--destructive-soft)',
              color: 'var(--destructive)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <IconWarning size={22} />
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ font: '600 15px/1.2 var(--font-sans)' }}>
                {textoDiferencia(e.linea.esperado, e.linea.real)} sin revisar
              </span>
              <span style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--foreground)' }}>
                {e.recepcion.albaran} · {diaTexto(e.recepcion.dia)} {e.recepcion.hora}
              </span>
            </span>
          </button>
        ))}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Segmented
            label="Historial"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'rec', label: 'Recepciones', count: entradas.length, icon: <IconRecepciones size={20} /> },
              { value: 'rot', label: 'Roturas', count: roturas.length, icon: <IconRotura size={20} /> },
            ]}
          />
          {tab === 'rec' &&
            (entradas.length ? (
              entradas.map(({ recepcion, linea }, i) => {
                const e = estadoLinea(linea);
                return (
                  <ListRow
                    key={recepcion.albaran}
                    onClick={() => onRecepcion(recepcion.albaran)}
                    title={recepcion.proveedor}
                    sub={`${diaTexto(recepcion.dia)} · ${recepcion.albaran}`}
                    right={
                      <Estado
                        tono={e.tono}
                        meta={linea.sinEscanear ? `${linea.esperado} previstas` : `${linea.real} de ${linea.esperado}`}
                      >
                        {e.texto}
                      </Estado>
                    }
                    last={i === entradas.length - 1}
                  />
                );
              })
            ) : (
              <Vacio>Todavía no ha entrado en ninguna recepción.</Vacio>
            ))}
          {tab === 'rot' &&
            (roturas.length ? (
              roturas.map((r, i) => (
                <ListRow
                  key={r.id}
                  title={r.motivo}
                  sub={`${diaTexto(r.dia)} · imputa ${r.imputa}`}
                  right={
                    <Estado tono={r.estado === 'Pendiente' ? 'neutro' : 'apagado'} meta={cajasN(r.cajas)}>
                      {r.estado}
                    </Estado>
                  }
                  last={i === roturas.length - 1}
                />
              ))
            ) : (
              <Vacio>Sin roturas registradas.</Vacio>
            ))}
        </div>
      </Body>
      <Footer>
        <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />} style={{ flex: '1 1 0' }}>
          Roturar
        </Button>
        <Button
          onClick={() => (pendientes.length ? onDiferencia(pendientes[0]) : onRecuento())}
          icon={<IconRevisar size={22} />}
          style={{ flex: '1 1 0' }}
        >
          Revisar
        </Button>
      </Footer>
    </div>
  );
}
