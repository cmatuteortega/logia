import Header from '../components/Header';
import { IconCheck, IconEtiqueta, IconRevisar, IconRotura, IconWarning } from '../components/icons';
import { Body, Button, Dato, Estado, Footer, Foto, ListRow, Marca, SectionTitle } from '../components/ui';
import {
  diaTexto,
  estadoLinea,
  estadoRecepcion,
  nombreProducto,
  porRevisar,
  type Datos,
  type Diferencia,
  type LineaRecibida,
  type RecepcionCerrada,
} from '../data/demo';

type Props = {
  datos: Datos;
  recepcion: RecepcionCerrada;
  onBack: () => void;
  onProducto: (id: string) => void;
  onDiferencia: (d: Diferencia) => void;
  onRotura: () => void;
};

export default function Recepcion({ datos, recepcion, onBack, onProducto, onDiferencia, onRotura }: Props) {
  const pendientes = recepcion.lineas.filter(porRevisar);
  const resto = recepcion.lineas.filter((l) => !porRevisar(l));
  const escaneadas = recepcion.lineas.filter((l) => !l.sinEscanear).length;

  const lista = (lineas: LineaRecibida[]) =>
    lineas.map((l, i) => {
      const e = estadoLinea(l);
      const pendiente = porRevisar(l);
      return (
        <ListRow
          key={l.producto}
          onClick={() => onProducto(l.producto)}
          lead={
            <Marca color={pendiente ? 'var(--destructive)' : e.tono === 'activo' ? 'var(--primary)' : 'var(--muted-foreground)'}>
              {pendiente ? (
                <IconWarning size={22} />
              ) : l.sinEscanear ? (
                <IconEtiqueta size={22} />
              ) : (
                <IconCheck size={22} strokeWidth={2.25} />
              )}
            </Marca>
          }
          title={nombreProducto(datos, l.producto)}
          sub={l.sinEscanear ? `${l.esperado} cajas previstas` : `${l.real} de ${l.esperado} cajas`}
          right={<Estado tono={e.tono}>{e.texto}</Estado>}
          last={i === lineas.length - 1}
        />
      );
    });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={recepcion.proveedor}
        sub={`${recepcion.albaran} · ${diaTexto(recepcion.dia)} ${recepcion.hora}`}
      />
      <Body>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <Dato label="Estado">{estadoRecepcion(recepcion, datos).texto}</Dato>
          <Dato label="Líneas">
            {escaneadas} de {recepcion.lineas.length}
          </Dato>
          <Dato label="Palets">{recepcion.palets}</Dato>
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
        <div>
          <SectionTitle>Documento</SectionTitle>
          <ListRow
            lead={<Foto src={recepcion.foto ?? null} alt="Albarán" />}
            title="Albarán original"
            sub={`Recibido por ${recepcion.recibidoPor}`}
            last
          />
        </div>
      </Body>
      <Footer>
        <Button onClick={onRotura} variant="dangerOutline" icon={<IconRotura size={22} />} style={{ flex: '1 1 0' }}>
          Roturar
        </Button>
        {pendientes.length > 0 && (
          <Button
            onClick={() => onDiferencia({ recepcion, linea: pendientes[0] })}
            icon={<IconRevisar size={22} />}
            style={{ flex: '1 1 0' }}
          >
            Revisar
          </Button>
        )}
      </Footer>
    </div>
  );
}
