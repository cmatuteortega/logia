import { useRef, useState } from 'react';
import { cantidad, euros, costeCaja, type MotivoConteo } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCheck, IconEtiqueta, IconFoto, IconMas, IconWarning } from '../components/icons';
import { Body, Button, Cifras, Estado, Footer, IconButton, LinkButton, ListRow, Marca, SectionTitle } from '../components/ui';
import { aceptarResto, cerrarEntrega, guardarLinea, lineaVacia, nuevaFoto, repetirFoto } from './acciones';
import { editar, type Entrega, type FotoRef, type Linea } from './almacen';
import { Aviso, aNumero, BotonVoz, Campo, Cantidad, Captura, FotoGuardada, SUAVE } from './piezas';
import { pronto } from './sync';
import { ErrorLectura, leer, type Perfil } from './supabase';

const POR_QUE: Record<MotivoConteo, string> = {
  fallo: 'Con este proveedor falló hace poco',
  importe: 'De lo más caro de la entrega',
  lectura: 'No se lee bien en el albarán',
};

const cajas = (n: number) => `${cantidad(n)} ${n === 1 ? 'caja' : 'cajas'}`;
const mal = (l: Linea) => l.contado !== null && (l.contado !== l.esperado || l.danado > 0);

function resumen(l: Linea): string {
  if (l.contado === null) return 'Sin contar';
  const d = l.contado - l.esperado;
  return (
    [d < 0 && `${d === -1 ? 'Falta' : 'Faltan'} ${cantidad(-d)}`, d > 0 && `${d === 1 ? 'Sobra' : 'Sobran'} ${cantidad(d)}`, l.danado > 0 && `${cantidad(l.danado)} mal`]
      .filter(Boolean)
      .join(' · ') || 'Correcta'
  );
}

type Vista = { v: 'lista' } | { v: 'linea'; linea: Linea; nueva?: boolean } | { v: 'datos' } | { v: 'foto' };

export default function Recibir({ perfil, entrega: e, onBack, onAviso }: { perfil: Perfil; entrega: Entrega; onBack: () => void; onAviso: (t: string) => void }) {
  const [vista, setVista] = useState<Vista>({ v: 'lista' });
  const lista = () => setVista({ v: 'lista' });

  if (vista.v === 'foto') {
    return (
      <Captura
        titulo="Albarán"
        guia="Que se vea el albarán entero, sin sombras"
        onBack={lista}
        onFoto={(b) => {
          lista();
          void repetirFoto(perfil, e.id, b);
        }}
      />
    );
  }
  if (vista.v === 'linea') {
    return (
      <FormLinea
        key={vista.linea.id}
        perfil={perfil}
        entrega={e}
        inicial={vista.linea}
        nueva={vista.nueva}
        onBack={lista}
        onSave={async (l) => {
          await guardarLinea(e.id, l);
          lista();
        }}
      />
    );
  }
  if (vista.v === 'datos') return <DatosAlbaran entrega={e} onBack={lista} />;

  const contar = e.lineas.filter((l) => l.conteo);
  const resto = e.lineas.filter((l) => !l.conteo);
  const faltaContar = contar.filter((l) => l.contado === null).length;
  const faltaResto = resto.filter((l) => l.contado === null).length;
  const incidencias = e.lineas.filter(mal);
  const cerrada = e.estado === 'cerrada';

  const cerrar = async () => {
    if (!e.proveedor.trim()) {
      onAviso('Falta el nombre del proveedor');
      setVista({ v: 'datos' });
      return;
    }
    await cerrarEntrega(e.id);
    onBack();
    onAviso(incidencias.length ? 'Entrega cerrada. La reclamación se prepara sola.' : 'Entrega cerrada');
  };

  const fila = (l: Linea, last: boolean) => {
    const pendiente = l.contado === null;
    return (
      <ListRow
        key={l.id}
        onClick={cerrada ? undefined : () => setVista({ v: 'linea', linea: l })}
        chevron={false}
        lead={
          <Marca color={pendiente ? 'var(--muted-foreground)' : mal(l) ? 'var(--destructive)' : 'var(--primary)'}>
            {pendiente ? <IconEtiqueta size={22} /> : mal(l) ? <IconWarning size={22} /> : <IconCheck size={22} strokeWidth={2.25} />}
          </Marca>
        }
        title={l.nombre}
        // A blind count is only blind if the expected figure is nowhere on screen.
        sub={pendiente && l.conteo ? POR_QUE[l.conteo] : `${pendiente ? '' : `${cantidad(l.contado!)} de `}${cajas(l.esperado)}${/^cajas?$/i.test(l.unidad) || !l.unidad ? '' : ` · ${l.unidad}`}`}
        right={<Estado tono={pendiente ? 'apagado' : mal(l) ? 'alerta' : 'activo'}>{pendiente && l.conteo ? 'Contar' : resumen(l)}</Estado>}
        last={last}
      />
    );
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={e.proveedor || (e.estado === 'por_leer' ? 'Entrega nueva' : 'Proveedor sin leer')}
        sub={[e.numero, e.fecha].filter(Boolean).join(' · ') || undefined}
        right={!cerrada && e.estado !== 'por_leer' && (
            <span style={{ paddingRight: 12 }}>
              <LinkButton onClick={() => setVista({ v: 'datos' })}>Corregir</LinkButton>
            </span>
          )}
      />
      <Body>
        {e.error && (
          <Aviso tono="alerta" titulo="El servidor no ha aceptado esta entrega">
            Sigue guardada en este móvil. {e.error}
          </Aviso>
        )}
        {e.estado === 'por_leer' && (
          <>
            {e.ilegible ? (
              <Aviso tono="alerta" titulo="No se ha podido leer el albarán">
                La foto está guardada. Repítela con más luz o apunta las líneas a mano.
              </Aviso>
            ) : (
              <Aviso titulo={navigator.onLine ? 'Leyendo el albarán…' : 'Sin conexión: se leerá al recuperarla'}>
                La foto ya está guardada. Si tienes prisa, apunta las líneas a mano.
              </Aviso>
            )}
            {e.fotos[0] && <FotoGuardada foto={e.fotos[0]} size={220} />}
          </>
        )}
        {contar.length > 0 && (
          <div>
            <SectionTitle>{cerrada ? 'Contadas' : faltaContar ? `Cuenta ${faltaContar === 1 ? 'esta' : `estas ${faltaContar}`}` : 'Contadas'}</SectionTitle>
            {contar.map((l, i) => fila(l, i === contar.length - 1))}
          </div>
        )}
        {resto.length > 0 && (
          <div>
            <SectionTitle>{contar.length ? 'El resto, de un vistazo' : 'Líneas'}</SectionTitle>
            {resto.map((l, i) => fila(l, i === resto.length - 1))}
          </div>
        )}
        {!cerrada && (
          <Button onClick={() => setVista({ v: 'linea', linea: lineaVacia(), nueva: true })} variant="secondary" icon={<IconMas size={20} />}>
            Añadir una línea
          </Button>
        )}
        {!cerrada && e.estado === 'en_curso' && faltaContar + faltaResto > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <LinkButton onClick={() => void cerrar()}>Cerrar sin comprobar todo</LinkButton>
          </div>
        )}
      </Body>
      {!cerrada && (
        <Footer>
          {e.estado === 'por_leer' ? (
            <Button onClick={() => setVista({ v: 'foto' })} variant={e.ilegible ? 'primary' : 'secondary'} icon={<IconFoto size={22} />} style={{ flex: 1 }}>
              Repetir foto
            </Button>
          ) : faltaContar > 0 ? (
            <Button onClick={() => setVista({ v: 'linea', linea: contar.find((l) => l.contado === null)! })} style={{ flex: 1 }}>
              Contar la siguiente
            </Button>
          ) : faltaResto > 0 ? (
            <Button onClick={() => void aceptarResto(e.id)} style={{ flex: 1 }}>
              {faltaResto === e.lineas.length ? 'Todo está correcto' : 'El resto está correcto'}
            </Button>
          ) : (
            <Button onClick={() => void cerrar()} style={{ flex: 1 }}>
              {incidencias.length ? `Cerrar con ${incidencias.length === 1 ? '1 incidencia' : `${incidencias.length} incidencias`}` : 'Cerrar entrega'}
            </Button>
          )}
        </Footer>
      )}
    </div>
  );
}

function DatosAlbaran({ entrega, onBack }: { entrega: Entrega; onBack: () => void }) {
  const [d, setD] = useState({ proveedor: entrega.proveedor, numero: entrega.numero, fecha: entrega.fecha });
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Datos del albarán" />
      <Body>
        <Campo label="Proveedor" value={d.proveedor} onChange={(proveedor) => setD({ ...d, proveedor })} />
        <Campo label="Número de albarán" value={d.numero} onChange={(numero) => setD({ ...d, numero })} />
        <Campo label="Fecha" value={d.fecha} onChange={(fecha) => setD({ ...d, fecha })} />
      </Body>
      <Footer>
        <Button
          onClick={() => {
            void editar(entrega.id, () => d).then(() => pronto());
            onBack();
          }}
          disabled={!d.proveedor.trim()}
          style={{ flex: 1 }}
        >
          Guardar
        </Button>
      </Footer>
    </div>
  );
}

function FormLinea({
  perfil,
  entrega,
  inicial,
  nueva = false,
  onBack,
  onSave,
}: {
  perfil: Perfil;
  entrega: Entrega;
  inicial: Linea;
  nueva?: boolean;
  onBack: () => void;
  onSave: (l: Linea) => Promise<void>;
}) {
  const [l, setL] = useState(inicial);
  // The expected figure shows up only once the person has given theirs.
  const [visto, setVisto] = useState(!inicial.conteo || inicial.contado !== null);
  const primera = useRef<number | null>(null);
  const [corregir, setCorregir] = useState(nueva);
  const [camara, setCamara] = useState<FotoRef['tipo'] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [importe, setImporte] = useState(inicial.importe === null ? '' : String(inicial.importe).replace('.', ','));

  const cambiar = (c: Partial<Linea>) => setL((x) => ({ ...x, ...c }));
  const leido = (c: Partial<Linea>) => cambiar({ ...c, corregida: !nueva });
  const fotos = entrega.fotos.filter((f) => f.linea_id === l.id);
  const falta = l.contado === null ? 0 : Math.max(0, l.esperado - l.contado);
  const coste = costeCaja(l);
  const conIncidencia = visto && mal(l);

  const conFoto = async (b: Blob) => {
    const tipo = camara!;
    setCamara(null);
    const ref = await nuevaFoto(perfil, b, tipo, l.id);
    await editar(entrega.id, (e) => ({ fotos: [...e.fotos, ref] }));
    pronto();
    if (tipo !== 'etiqueta') return;
    setOcupado(true);
    try {
      const r = await leer('etiqueta', { imagen: b });
      cambiar({ ean: r.ean || l.ean, lote: r.lote || l.lote, caducidad: r.caducidad ?? l.caducidad });
      setAviso(r.caducidad ? null : 'No se ve la caducidad en la etiqueta. Escríbela.');
    } catch (e) {
      setAviso(
        e instanceof ErrorLectura && e.fallo === 'sin_conexion'
          ? 'Sin conexión: escribe la caducidad a mano.'
          : 'No se ha podido leer la etiqueta. Escribe la caducidad.',
      );
    }
    setOcupado(false);
  };

  const conVoz = async (audio: Blob) => {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await leer('conteo', { audio, producto: l.nombre });
      cambiar(r);
    } catch (e) {
      setAviso(
        e instanceof ErrorLectura && e.fallo === 'sin_conexion'
          ? 'Sin conexión no puedo escucharte. Escribe la cantidad.'
          : 'No te he entendido. Repítelo o escribe la cantidad.',
      );
    }
    setOcupado(false);
  };

  if (camara) {
    return (
      <Captura
        titulo={camara === 'etiqueta' ? 'Etiqueta' : 'Incidencia'}
        guia={camara === 'etiqueta' ? 'Que se lean el lote y la caducidad' : 'Que se vea el daño o lo que falta'}
        onBack={() => setCamara(null)}
        onFoto={(b) => void conFoto(b)}
      />
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={nueva ? 'Línea nueva' : l.nombre} sub={nueva ? undefined : l.unidad || undefined} />
      <Body>
        {corregir && (
          <>
            <Campo label="Producto" value={l.nombre} onChange={(nombre) => leido({ nombre })} />
            <Cantidad label="Cajas en el albarán" value={l.esperado} onChange={(n) => leido({ esperado: n ?? 0 })} />
            <Campo
              label="Importe de la línea (€)"
              inputMode="decimal"
              value={importe}
              onChange={(t) => {
                setImporte(t);
                leido({ importe: aNumero(t) });
              }}
            />
          </>
        )}
        <Cantidad
          label="Cajas que han llegado"
          hint={visto ? undefined : 'cuenta también las dañadas'}
          value={l.contado}
          onChange={(contado) => cambiar({ contado, danado: Math.min(l.danado, contado ?? 0) })}
        />
        <Cantidad label="De esas, dañadas" value={l.danado} onChange={(n) => cambiar({ danado: Math.min(n ?? 0, l.contado ?? 0) })} />
        <div style={{ display: 'flex', gap: 10 }}>
          <BotonVoz ocupado={ocupado} onAudio={(b) => void conVoz(b)} onFallo={() => setAviso('No hay acceso al micrófono.')}>
            Decirlo
          </BotonVoz>
        </div>
        {aviso && <Aviso titulo={aviso} />}

        {visto && !corregir && (
          <>
            {l.contado !== null && (
              <Cifras
                items={[
                  { label: 'Albarán', value: cantidad(l.esperado) },
                  { label: 'Contadas', value: cantidad(l.contado) },
                  { label: 'Mal', value: cantidad(falta + l.danado), alert: falta + l.danado > 0 },
                ]}
              />
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={SUAVE}>
                {cajas(l.esperado)} en el albarán{l.importe !== null ? ` · ${euros(l.importe)}` : ' · sin precio'}
              </span>
              <LinkButton onClick={() => setCorregir(true)}>Está mal leído</LinkButton>
            </div>
          </>
        )}
        {conIncidencia && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {falta + l.danado > 0 && (
              <Aviso tono="alerta" titulo={resumen(l)}>
                {coste !== null ? `Se reclamarán ${euros((falta + l.danado) * coste)}.` : 'El albarán no trae precio: la oficina pondrá el importe.'}
                {fotos.length === 0 && ' Haz una foto: es la prueba.'}
              </Aviso>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {fotos.map((f) => (
                <FotoGuardada key={f.id} foto={f} />
              ))}
              <IconButton
                onClick={() => setCamara('incidencia')}
                label="Hacer foto de la incidencia"
                style={{ width: 78, height: 78, border: '1px dashed var(--muted-foreground)' }}
              >
                <IconFoto />
              </IconButton>
            </div>
          </div>
        )}
        {visto && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle right={<LinkButton onClick={() => setCamara('etiqueta')}>Leer etiqueta</LinkButton>}>Caducidad, si es fresco</SectionTitle>
            <Campo label="Fecha" type="date" value={l.caducidad ?? ''} onChange={(v) => cambiar({ caducidad: v || null })} />
            <Campo label="Lote" value={l.lote} onChange={(lote) => cambiar({ lote })} />
          </div>
        )}
      </Body>
      <Footer>
        <Button
          disabled={l.contado === null || !l.nombre.trim() || ocupado}
          onClick={() => {
            // Right first time: nothing else to look at. Otherwise show the difference once.
            if (!visto && l.contado !== l.esperado) {
              primera.current = l.contado;
              setVisto(true);
              return;
            }
            // A figure changed after seeing the expected one is no longer a blind count.
            const ciegas = !visto || primera.current === l.contado || (l.modo === 'ciegas' && l.contado === inicial.contado);
            void onSave({ ...l, modo: l.conteo && ciegas ? 'ciegas' : 'manual' });
          }}
          style={{ flex: 1 }}
        >
          {visto ? (conIncidencia ? 'Guardar incidencia' : 'Guardar') : 'Comprobar'}
        </Button>
      </Footer>
    </div>
  );
}
