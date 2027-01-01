import { useState } from 'react';
import Header from '../components/Header';
import { IconCheck, IconEtiqueta, IconRevisar, IconRotura, IconWarning } from '../components/icons';
import { Aviso, Body, Button, Dato, Estado, Footer, Foto, FotoGrande, LinkButton, ListRow, Marca, SectionTitle, Vacio } from '../components/ui';
import { cantidad, euros } from '../../supabase/functions/_shared/reglas';
import { useFuente } from '../datos/fuente';
import { cadTexto, contadoDe, danadoDe, diaLargo, esHoy, estadoEntrega, estadoLinea, hora, porRevisar, type Diferencia } from '../datos/logica';
import { ControlesEntrega } from './Controles';
import type { Datos, Entrega, FotoRef, Linea } from '../datos/tipos';
import { useServidor } from '../hooks/useServidor';

type Props = {
  datos: Datos;
  entrega: Entrega;
  onBack: () => void;
  onProducto: (id: string) => void;
  /** Missing for whoever does not decide on them. */
  onDiferencia?: (d: Diferencia) => void;
  /** Missing where there is nothing to open. */
  onRegistro?: (id: string) => void;
  /** Missing when this person cannot record one here. */
  onRotura?: () => void;
};

export default function Recepcion({ datos, entrega, onBack, onProducto, onDiferencia, onRegistro, onRotura }: Props) {
  const tienda = Object.keys(datos.tiendas).length > 1 && datos.tiendas[entrega.tienda_id];
  const pendientes = entrega.lineas.filter((l) => porRevisar(entrega, l));
  const resto = entrega.lineas.filter((l) => !porRevisar(entrega, l));
  const comprobadas = entrega.lineas.filter((l) => l.contado !== null).length;
  const paginas = entrega.fotos.filter((f) => f.tipo === 'albaran');
  const impuestos = entrega.impuestos ?? [];
  const [grande, setGrande] = useState<FotoRef | null>(null);
  const evidencias = entrega.fotos.filter((f) => f.tipo === 'incidencia');

  const lista = (lineas: Linea[]) =>
    lineas.map((l, i) => {
      const e = estadoLinea(l);
      const pendiente = porRevisar(entrega, l);
      const { producto_id } = l;
      const contado = contadoDe(l);
      return (
        <ListRow
          key={l.id}
          onClick={producto_id ? () => onProducto(producto_id) : undefined}
          lead={
            <Marca color={pendiente ? 'var(--destructive)' : e.tono === 'activo' ? 'var(--primary)' : 'var(--muted-foreground)'}>
              {pendiente ? (
                <IconWarning size={22} />
              ) : contado === null ? (
                <IconEtiqueta size={22} />
              ) : (
                <IconCheck size={22} strokeWidth={2.25} />
              )}
            </Marca>
          }
          title={l.nombre}
          sub={[
            contado === null ? `${cantidad(l.esperado)} cajas previstas` : `${cantidad(contado)} de ${cantidad(l.esperado)} cajas`,
            danadoDe(l) > 0 && `${cantidad(danadoDe(l))} mal`,
            l.caducidad && `cad. ${cadTexto(l.caducidad)}`,
            l.lote && `lote ${l.lote}`,
            ...(l.lotes ?? []).map((x) => ['y', x.caducidad && `cad. ${cadTexto(x.caducidad)}`, x.lote && `lote ${x.lote}`].filter(Boolean).join(' ')),
          ]
            .filter(Boolean)
            .join(' · ')}
          right={<Estado tono={e.tono}>{e.texto}</Estado>}
          last={i === lineas.length - 1}
        />
      );
    });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={entrega.proveedor || 'Proveedor sin nombre'}
        sub={[entrega.numero, `${esHoy(entrega.iniciada_at) ? 'hoy' : diaLargo(entrega.iniciada_at)} ${hora(entrega.cerrada_at ?? entrega.iniciada_at)}`, tienda].filter(Boolean).join(' · ')}
      />
      <Body>
        {entrega.error && (
          <Aviso tono="alerta" titulo="El servidor no ha aceptado esta recepción">
            Sigue guardada en este móvil. {entrega.error}
          </Aviso>
        )}
        {entrega.marcada && <Aviso titulo="Marcada para el responsable" />}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <Dato label="Estado">{estadoEntrega(entrega, datos).texto}</Dato>
          <Dato label="Líneas">
            {comprobadas} de {entrega.lineas.length}
          </Dato>
          <Dato label="Palets">{entrega.palets ?? '–'}</Dato>
        </div>
        {pendientes.length > 0 && (
          <div>
            <SectionTitle>Por revisar</SectionTitle>
            {lista(pendientes)}
          </div>
        )}
        {resto.length > 0 && (
          <div>
            <SectionTitle>{pendientes.length ? 'El resto' : 'Líneas'}</SectionTitle>
            {lista(resto)}
          </div>
        )}
        {onRegistro && <ControlesEntrega entrega={entrega} onRegistro={onRegistro} />}
        <div>
          <SectionTitle>Documento</SectionTitle>
          <ListRow
            lead={<Foto foto={paginas[0]} alt="Albarán" />}
            onClick={paginas.length ? () => setGrande(paginas[0]) : undefined}
            title={paginas.length > 1 ? `Albarán original · ${paginas.length} fotos` : 'Albarán original'}
            sub={`Recibido por ${datos.personas[entrega.creada_por] ?? 'la tienda'}`}
            last
          />
          {!!entrega.total && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, margin: '6px 0' }}>
              <Dato label="Total con IVA">{euros(entrega.total)}</Dato>
              {impuestos.length > 0 && <Dato label="IVA">{impuestos.map((i) => `${euros(i.cuota)} al ${cantidad(i.tipo)} %`).join(' · ')}</Dato>}
            </div>
          )}
          {paginas.length > 1 && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
              {paginas.slice(1).map((f) => (
                <Ampliable key={f.id} foto={f} alt="Página del albarán" onClick={() => setGrande(f)} />
              ))}
            </div>
          )}
          {evidencias.length > 0 && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
              {evidencias.map((f) => (
                <Ampliable key={f.id} foto={f} alt="Foto del producto" onClick={() => setGrande(f)} />
              ))}
            </div>
          )}
        </div>
      </Body>
      {(onRotura || (onDiferencia && pendientes.length > 0)) && <Footer>
        {onRotura && (
          <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />} style={{ flex: '1 1 0' }}>
            Roturar
          </Button>
        )}
        {onDiferencia && pendientes.length > 0 && (
          <Button
            onClick={() => onDiferencia({ entrega, linea: pendientes[0] })}
            icon={<IconRevisar size={22} />}
            style={{ flex: '1 1 0' }}
          >
            Revisar
          </Button>
        )}
      </Footer>}
      {grande && <FotoGrande foto={grande} onCerrar={() => setGrande(null)} />}
    </div>
  );
}

const Ampliable = ({ foto, alt, onClick }: { foto: FotoRef; alt: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label={`Ampliar: ${alt}`} style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer' }}>
    <Foto foto={foto} alt={alt} size={104} />
  </button>
);

/** One that this phone no longer keeps, brought from the server to look at it. Nothing about it can
 *  be changed from here. */
export function Archivada({ id, ...p }: Pick<Props, 'datos' | 'onBack' | 'onProducto'> & { id: string }) {
  const { verEntrega } = useFuente();
  const { datos: r, fallo, recargar } = useServidor(async () => ({ entrega: await verEntrega(id) }));
  if (r?.entrega) return <Recepcion {...p} entrega={r.entrega} />;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={p.onBack} title="Recepción" />
      <Body>
        {fallo && (
          <Aviso titulo="No se ha podido traer" accion={<LinkButton onClick={() => void recargar()}>Reintentar</LinkButton>}>
            Ya no está en este móvil: hace falta conexión para verla.
          </Aviso>
        )}
        {!fallo && <Vacio>{r ? 'Esta recepción ya no existe.' : 'Buscando…'}</Vacio>}
      </Body>
    </div>
  );
}
