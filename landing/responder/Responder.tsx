import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cantidad, COMO_ABONA, detalleLinea, euros, importeAceptado, MOTIVOS_RESPUESTA, reclamadas } from '../../supabase/functions/_shared/reglas';
import logo from '../img/alba-ai-green.svg';
import Header from '../../src/components/Header';
import { IconCheck } from '../../src/components/icons';
import { StepperRow } from '../../src/components/Stepper';
import { Aviso, Body, Button, Campo, Cifras, Desplegable, Estado, Footer, ListRow, PedirFoto, RADIUS, SectionTitle, Segmented, Vacio } from '../../src/components/ui';
import { cajasN, diaTexto, hora } from '../../src/datos/logica';
import { reducir } from '../../src/hooks/useCamera';
import { Fallo, pedir, type Foto, type Incidencia, type Linea, type Motivo } from './datos';

const FALLOS: Record<Motivo, [string, string]> = {
  enlace: ['Este enlace ya no sirve', 'Puede haber caducado, o quien os lo envió lo ha anulado. Pedidle otro respondiendo a su correo.'],
  cerrada: ['Ya no se puede cambiar', 'La reclamación se ha resuelto mientras respondíais. Volved a abrir el enlace para ver cómo ha quedado.'],
  fotos: ['Las fotos pesan demasiado', 'Quitad alguna y volved a enviar.'],
  servidor: ['No se ha podido conectar', 'Comprobad la conexión y probad otra vez. No se ha perdido nada de lo que habéis puesto.'],
};
const MAX_FOTOS = 3;
const OTRO = 'Otro motivo';

/** What is said about one line. `n` is null until somebody chooses. */
type Dicho = { n: number | null; parte: boolean; motivo: string; otro: boolean };
type Dichos = Record<string, Dicho>;
type Paso = 'ver' | 'lineas' | 'enviar';

const mayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);
const suave: CSSProperties = { font: '400 14px/1.45 var(--font-sans)', color: 'var(--muted-foreground)' };
const cifra = (importe: number | null) => (importe === null ? 'Sin precio' : euros(importe));

const deAntes = (l: Linea): Dicho => ({
  n: l.aceptada,
  parte: !!l.aceptada && l.aceptada < reclamadas(l),
  motivo: l.motivo,
  otro: !!l.motivo && !MOTIVOS_RESPUESTA.includes(l.motivo),
});
/** Nothing is missing from what is said about a line. */
const dicha = (l: Linea, d: Dicho) => d.n !== null && d.n <= reclamadas(l) && (d.n === reclamadas(l) || !!d.motivo.trim());

const aBase64 = async (b: Blob) => {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let t = '';
  for (let i = 0; i < bytes.length; i += 8192) t += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(t);
};

function Marco({ proveedor, children }: { proveedor?: string; children: ReactNode }) {
  return (
    <div style={{ height: '100dvh', boxSizing: 'border-box', paddingBottom: 'env(safe-area-inset-bottom)', maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', background: 'var(--background)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 'calc(12px + env(safe-area-inset-top)) 16px 12px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ flex: 1 }}>
          <img src={logo} alt="Alba AI" style={{ display: 'block', height: 26, width: 'auto' }} />
        </div>
        {proveedor && <span style={{ font: '400 13px/1.2 var(--font-sans)', color: 'var(--muted-foreground)', textAlign: 'right' }}>{proveedor}</span>}
      </div>
      {children}
    </div>
  );
}

const Imagen = ({ src, alt, size = 104 }: { src: string; alt: string; size?: number }) => (
  <a href={src} target="_blank" rel="noreferrer" style={{ display: 'block', width: size, height: size, borderRadius: RADIUS, overflow: 'hidden', background: 'var(--muted)', flexShrink: 0 }}>
    <img src={src} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
  </a>
);
const Fotos = ({ children }: { children: ReactNode }) => <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div>;

const Problema = ({ motivo, children }: { motivo: Motivo; children?: ReactNode }) => (
  <Aviso tono="alerta" titulo={FALLOS[motivo][0]} accion={children}>
    {FALLOS[motivo][1]}
  </Aviso>
);

export default function Responder({ codigo }: { codigo: string }) {
  const [i, setI] = useState<Incidencia | null>(null);
  const [fallo, setFallo] = useState<Motivo | null>(null);
  const [paso, setPaso] = useState<Paso>('ver');
  const [dichos, setDichos] = useState<Dichos>({});
  const [nuevas, setNuevas] = useState<{ blob: Blob; url: string }[]>([]);
  const [como, setComo] = useState<'rectificativa' | 'factura'>('rectificativa');
  const [ref, setRef] = useState('');
  const [de, setDe] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  const recibir = useCallback((x: Incidencia) => {
    setI(x);
    setDichos(Object.fromEntries(x.lineas.map((l) => [l.linea_id, deAntes(l)])));
    setComo(x.respuesta?.como ?? 'rectificativa');
    setRef(x.respuesta?.ref ?? '');
    setDe(x.respuesta?.de ?? '');
  }, []);
  const abrir = useCallback(async () => {
    setFallo(null);
    try {
      recibir(await pedir(codigo));
    } catch (e) {
      setFallo(e instanceof Fallo ? e.motivo : 'servidor');
    }
  }, [codigo, recibir]);
  useEffect(() => void abrir(), [abrir]);

  if (!i)
    return (
      <Marco>
        <Body>
          {fallo ? (
            <Problema motivo={fallo}>
              {fallo === 'servidor' && (
                <Button onClick={() => void abrir()} style={{ height: 44, padding: '0 14px', fontSize: 14, flexShrink: 0 }}>
                  Reintentar
                </Button>
              )}
            </Problema>
          ) : (
            <Vacio>Abriendo la incidencia…</Vacio>
          )}
        </Body>
      </Marco>
    );

  const poner = (id: string, x: Partial<Dicho>) => setDichos((d) => ({ ...d, [id]: { ...d[id], ...x } }));
  const total = i.lineas.reduce((t, l) => t + (importeAceptado(l, Math.min(dichos[l.linea_id].n ?? 0, reclamadas(l))) ?? 0), 0);
  const algo = i.lineas.some((l) => dichos[l.linea_id].n);
  const conPrecio = i.lineas.some((l) => l.importe !== null);
  const suyas = i.fotos.filter((f) => f.tipo === 'respuesta');
  const albaran = i.numero ? `Albarán ${i.numero}` : 'Albarán sin número';
  const ir = (p: Paso) => {
    setFallo(null);
    setPaso(p);
  };

  const enviar = async () => {
    setEnviando(true);
    setFallo(null);
    try {
      const fotos = await Promise.all(nuevas.map((f) => aBase64(f.blob)));
      const lineas = i.lineas.map((l) => ({ linea_id: l.linea_id, aceptada: dichos[l.linea_id].n!, motivo: dichos[l.linea_id].motivo.trim() }));
      recibir(await pedir(codigo, { de: de.trim(), como, ref: ref.trim(), lineas, fotos }));
      nuevas.forEach((f) => URL.revokeObjectURL(f.url));
      setNuevas([]);
      setEnviada(true);
      setPaso('ver');
    } catch (e) {
      setFallo(e instanceof Fallo ? e.motivo : 'servidor');
    } finally {
      setEnviando(false);
    }
  };

  const adjuntar = async (elegidas: FileList | null) => {
    setFallo(null);
    for (const f of [...(elegidas ?? [])].slice(0, MAX_FOTOS - nuevas.length)) {
      const blob = await reducir(f).catch(() => null);
      if (blob) setNuevas((xs) => (xs.length < MAX_FOTOS ? [...xs, { blob, url: URL.createObjectURL(blob) }] : xs));
    }
    if (archivo.current) archivo.current.value = '';
  };

  if (paso === 'lineas') {
    const faltan = i.lineas.filter((l) => !dicha(l, dichos[l.linea_id])).length;
    return (
      <Marco proveedor={i.proveedor}>
        <Header onBack={() => ir('ver')} title="Vuestra respuesta" sub={`${albaran} · ${i.cadena}`} />
        <Body gap={26}>
          {i.lineas.map((l) => (
            <LineaRespuesta key={l.linea_id} linea={l} foto={i.fotos.find((f) => f.linea_id === l.linea_id)} dicho={dichos[l.linea_id]} onDicho={(x) => poner(l.linea_id, x)} />
          ))}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--border)', paddingTop: 20 }}>
            <SectionTitle>Vuestras fotos, si ayudan</SectionTitle>
            <Fotos>
              {suyas.map((f) => (
                <Imagen key={f.id} src={f.url} alt="Foto que ya habéis enviado" size={78} />
              ))}
              {nuevas.map((f) => (
                <div key={f.url} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <img src={f.url} alt="Foto para enviar" style={{ width: 78, height: 78, objectFit: 'cover', borderRadius: RADIUS }} />
                  <Button
                    onClick={() => {
                      URL.revokeObjectURL(f.url);
                      setNuevas((xs) => xs.filter((x) => x !== f));
                    }}
                    variant="secondary"
                    style={{ width: 78, height: 44, padding: 0, fontSize: 13 }}
                  >
                    Quitar
                  </Button>
                </div>
              ))}
              {nuevas.length < MAX_FOTOS && suyas.length + nuevas.length < 6 && <PedirFoto onClick={() => archivo.current?.click()} label="Añadir una foto" />}
            </Fotos>
            <input ref={archivo} type="file" accept="image/*" multiple hidden onChange={(e) => void adjuntar(e.target.files)} />
          </div>
        </Body>
        <Footer>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}>
            <span style={{ font: '400 13px/1.2 var(--font-sans)', color: 'var(--muted-foreground)' }}>Abonaríais, de {euros(i.importe)}</span>
            <span style={{ font: '600 22px/1.1 var(--font-mono)' }}>{euros(total)}</span>
          </div>
          <Button onClick={() => ir('enviar')} disabled={faltan > 0} style={{ flex: 1 }}>
            {faltan ? (faltan === 1 ? 'Falta una línea' : `Faltan ${faltan} líneas`) : 'Continuar'}
          </Button>
        </Footer>
      </Marco>
    );
  }

  if (paso === 'enviar')
    return (
      <Marco proveedor={i.proveedor}>
        <Header onBack={() => ir('lineas')} title="Revisar y enviar" sub={`${albaran} · ${i.cadena}`} />
        <Body>
          <Cifras items={[{ label: 'Abonáis', value: euros(total) }, { label: 'No aceptáis', value: euros(i.importe - total) }]} />
          <div>
            {i.lineas.map((l, k) => {
              const n = dichos[l.linea_id].n!;
              return (
                <ListRow
                  key={l.linea_id}
                  title={l.nombre}
                  sub={n === 0 ? 'No la aceptáis' : `Aceptáis ${cajasN(n)}${n < reclamadas(l) ? ` de ${cantidad(reclamadas(l))}` : ''}`}
                  right={<Estado tono={n ? 'activo' : 'apagado'}>{l.importe === null ? 'Sin precio' : euros(importeAceptado(l, n)!)}</Estado>}
                  last={k === i.lineas.length - 1}
                />
              );
            })}
          </div>
          {algo && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SectionTitle>Cómo lo abonáis</SectionTitle>
                <Segmented label="Cómo lo abonáis" value={como} onChange={setComo} options={[{ value: 'rectificativa', label: 'Rectificativa' }, { value: 'factura', label: 'Próxima factura' }]} />
              </div>
              <Campo label="Número de factura, si ya lo tenéis" value={ref} onChange={(t) => setRef(t.slice(0, 60))} />
            </>
          )}
          <Campo label="Quién responde" value={de} onChange={(t) => setDe(t.slice(0, 80))} />
          {fallo && <Problema motivo={fallo} />}
          <div style={suave}>Podéis cambiar la respuesta desde este mismo enlace hasta que {i.cadena} la revise. <a href="/privacidad" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Privacidad</a></div>
        </Body>
        <Footer>
          <Button onClick={() => void enviar()} disabled={enviando || !de.trim()} icon={<IconCheck size={22} />} style={{ flex: 1 }}>
            {enviando ? 'Enviando…' : 'Enviar respuesta'}
          </Button>
        </Footer>
      </Marco>
    );

  const abierta = i.estado === 'abierta' || i.estado === 'respondida';
  const r = i.respuesta;
  const paraAbono = r?.como ? ` Lo abonáis en ${COMO_ABONA[r.como]}${r.ref ? `, ${r.ref}` : ''}.` : '';
  return (
    <Marco proveedor={i.proveedor}>
      <Body gap={16}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
          <h1 style={{ margin: 0, font: '400 24px/1.15 var(--font-heading)', textWrap: 'balance' }}>{i.cadena} ha encontrado diferencias en vuestra entrega</h1>
          <div style={suave}>
            {albaran} · recibido el {new Date(i.recibida_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} en {i.tienda}
          </div>
        </div>
        {i.estado === 'respondida' && r && (
          <Aviso titulo={enviada ? 'Respuesta enviada' : 'Ya habéis respondido'}>
            {conPrecio ? `Aceptáis ${euros(r.importe)} de ${euros(i.importe)}.` : ''}
            {paraAbono} {i.cadena} tiene que revisarla.
          </Aviso>
        )}
        {i.insistida && r && (
          <Aviso tono="alerta" titulo={`${i.cadena} os pide que lo reviséis`}>
            No están de acuerdo con vuestra respuesta anterior. Está guardada: podéis cambiarla y volver a enviarla.
          </Aviso>
        )}
        {i.estado === 'aceptada' && (
          <Aviso titulo={i.pactado !== null ? `${i.cadena} ha aceptado vuestra respuesta` : `${i.cadena} cuenta con vuestro abono`}>
            {i.pactado !== null ? `Queda pendiente el abono${conPrecio ? ` de ${euros(i.pactado)}` : ''}.${paraAbono}` : null}
          </Aviso>
        )}
        {i.estado === 'cobrada' && <Aviso titulo="Abono recibido">Esta incidencia está cerrada.</Aviso>}
        {i.estado === 'descartada' && <Aviso titulo={`${i.cadena} ha retirado la reclamación`}>No tenéis que hacer nada.</Aviso>}
        {i.estado === 'rechazada' && <Aviso titulo="Ahora no admite respuesta">Si queréis cambiar algo, responded al correo de {i.cadena}.</Aviso>}
        <Cifras items={[{ label: 'Abono que piden', value: euros(i.importe) }, { label: 'Líneas afectadas', value: `${i.lineas.length} de ${i.lineas_albaran}` }]} />
        {i.lineas.map((l) => {
          const fotos = i.fotos.filter((f) => f.tipo === 'incidencia' && f.linea_id === l.linea_id);
          return (
            <div key={l.linea_id} style={{ border: '1px solid var(--border)', borderRadius: RADIUS, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <h2 style={{ margin: 0, font: '600 16px/1.2 var(--font-sans)' }}>{l.nombre}</h2>
                  <div style={{ font: '600 14px/1.3 var(--font-sans)', color: 'var(--destructive)' }}>{mayuscula(detalleLinea(l))}</div>
                  <div style={{ font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{[l.unidad, l.lote && `lote ${l.lote}`].filter(Boolean).join(' · ')}</div>
                </div>
                <div style={{ font: l.importe === null ? '400 14px/1.2 var(--font-sans)' : '600 16px/1.2 var(--font-mono)' }}>{cifra(l.importe)}</div>
              </div>
              {fotos.length > 0 && (
                <Fotos>
                  {fotos.map((f) => (
                    <Imagen key={f.id} src={f.url} alt={`Foto de ${l.nombre}`} />
                  ))}
                </Fotos>
              )}
            </div>
          );
        })}
        <Grupo titulo="El albarán" fotos={i.fotos.filter((f) => f.tipo === 'albaran')} />
        <Grupo titulo="Vuestras fotos" fotos={suyas} />
        <div style={suave}>
          Comprobado al recibirlo, {diaTexto(i.recibida_at) === 'hoy' ? 'hoy' : `el ${diaTexto(i.recibida_at)}`} a las {hora(i.recibida_at)}.{conPrecio && ' Los importes salen de los precios de vuestro albarán.'}
        </div>
      </Body>
      {abierta && (
        <Footer>
          <Button onClick={() => ir('lineas')} variant="secondary" style={{ flex: 1 }}>
            {r ? 'Cambiar la respuesta' : 'Línea a línea'}
          </Button>
          {!r && (
            <Button
              onClick={() => {
                setDichos(Object.fromEntries(i.lineas.map((l) => [l.linea_id, { n: reclamadas(l), parte: false, motivo: '', otro: false }])));
                ir('enviar');
              }}
              style={{ flex: 1 }}
            >
              Aceptar todo
            </Button>
          )}
        </Footer>
      )}
    </Marco>
  );
}

const Grupo = ({ titulo, fotos }: { titulo: string; fotos: Foto[] }) =>
  fotos.length > 0 && (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <SectionTitle>{titulo}</SectionTitle>
      <Fotos>
        {fotos.map((f) => (
          <Imagen key={f.id} src={f.url} alt={titulo} />
        ))}
      </Fotos>
    </div>
  );

function LineaRespuesta({ linea: l, foto, dicho: d, onDicho }: { linea: Linea; foto?: Foto; dicho: Dicho; onDicho: (x: Partial<Dicho>) => void }) {
  const todas = reclamadas(l);
  const valor = d.n === null && !d.parte ? '' : d.parte ? 'parte' : d.n === todas ? 'si' : 'no';
  const motivos = [...MOTIVOS_RESPUESTA, OTRO];
  return (
    <section aria-label={l.nombre} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {foto && <Imagen src={foto.url} alt={`Foto de ${l.nombre}`} size={52} />}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 style={{ margin: 0, font: '600 16px/1.2 var(--font-sans)' }}>{l.nombre}</h2>
          <div style={{ font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{mayuscula(detalleLinea(l))}</div>
        </div>
        <div style={{ font: l.importe === null ? '400 14px/1.2 var(--font-sans)' : '600 16px/1.2 var(--font-mono)' }}>{cifra(l.importe)}</div>
      </div>
      <Segmented
        label={`Respuesta sobre ${l.nombre}`}
        value={valor}
        onChange={(v) => onDicho(v === 'si' ? { n: todas, parte: false } : v === 'no' ? { n: 0, parte: false } : { n: Math.max(1, Math.floor(todas / 2)), parte: true })}
        options={[{ value: 'si', label: 'Aceptar' }, ...(todas > 1 ? [{ value: 'parte', label: 'Una parte' }] : []), { value: 'no', label: 'No aceptar' }]}
      />
      {d.parte && (
        <StepperRow
          label="Cajas que aceptáis"
          hint={`de ${cantidad(todas)}${l.importe !== null && d.n !== null ? ` · ${euros(importeAceptado(l, d.n)!)}` : ''}`}
          value={d.n}
          onChange={(n) => onDicho({ n: n === null ? null : Math.min(n, todas) })}
        />
      )}
      {valor !== '' && valor !== 'si' && d.n !== todas && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, font: '600 14px/1.2 var(--font-sans)' }}>
            {d.parte ? 'Por qué no el resto' : 'Por qué no la aceptáis'}
            <Desplegable
              label={`Motivo sobre ${l.nombre}`}
              value={d.otro ? OTRO : d.motivo || null}
              options={motivos.map((m) => ({ value: m, label: m }))}
              onChange={(m) => onDicho(m === OTRO ? { otro: true, motivo: '' } : { otro: false, motivo: m })}
            />
          </div>
          {d.otro && <Campo label="Contadlo en una frase" value={d.motivo} onChange={(t) => onDicho({ motivo: t.slice(0, 200) })} />}
        </>
      )}
    </section>
  );
}
