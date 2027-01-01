import { useRef, useState } from 'react';
import { costeCaja, euros, faltaLote } from '../../supabase/functions/_shared/reglas';
import UI from '../ds';
import Camera from './Camera';
import Header from '../components/Header';
import { aNumero, StepperRow } from '../components/Stepper';
import { IconFlag, IconRotura, IconWarning } from '../components/icons';
import { Aviso, Body, BotonVoz, Button, Campo, Footer, Foto, IconButton, LinkButton, PedirFoto, RADIUS, SectionTitle } from '../components/ui';
import { ErrorLectura, useFuente } from '../datos/fuente';
import { cadTexto, cajasN, conIncidencia } from '../datos/logica';
import type { Entrega, FotoRef, Linea, LoteLinea } from '../datos/tipos';

type Props = {
  entrega: Entrega;
  linea: Linea;
  /** It is not on the note: the person writes everything. */
  nueva: boolean;
  onBack: () => void;
  onToggleFlag: () => void;
  onRotura: (l: Linea) => void;
  onSave: (l: Linea) => void;
};

type Etiqueta = 'sin_leer' | 'leyendo' | 'leida' | 'ilegible' | 'sin_conexion';

const SMALL = { font: '400 13px/1.35 var(--font-sans)', color: 'var(--muted-foreground)' };

const ESTADO: Record<Etiqueta, [string, string]> = {
  sin_leer: ['Etiqueta sin leer', 'Se muestran los datos del albarán. La foto es opcional.'],
  leyendo: ['Leyendo la etiqueta…', 'Puedes seguir mientras tanto.'],
  leida: ['Leído de la etiqueta', 'EAN y caducidad guardados en la ficha del producto'],
  ilegible: ['No se ha podido leer la etiqueta', 'La foto está guardada. Escribe la caducidad.'],
  sin_conexion: ['Sin conexión para leer la etiqueta', 'La foto está guardada. Escribe la caducidad.'],
};

const PIDE = {
  contar: 'Cuéntalo',
  caducidad: 'Foto de la etiqueta',
  foto: 'Foto del estado',
};

export default function LineaForm({ entrega, linea: inicial, nueva, onBack, onToggleFlag, onRotura, onSave }: Props) {
  const fuente = useFuente();
  const { peticion } = inicial;
  // Counted blind: the expected figure shows up only once the person has given theirs.
  const ciegas = peticion?.tipo === 'contar' && inicial.contado === null;
  const [visto, setVisto] = useState(!ciegas);
  const primera = useRef<number | null>(null);
  const [l, setL] = useState<Linea>(ciegas || nueva ? inicial : { ...inicial, contado: inicial.contado ?? inicial.esperado });
  const [tocada, setTocada] = useState(false);
  const [palets, setPalets] = useState(entrega.palets);
  const [corregir, setCorregir] = useState(nueva);
  const [importe, setImporte] = useState(inicial.importe === null ? '' : String(inicial.importe).replace('.', ','));
  const fotos = entrega.fotos.filter((f) => f.linea_id === l.id);
  const etiquetaFoto = fotos.filter((f) => f.tipo === 'etiqueta').at(-1);
  const [etiqueta, setEtiqueta] = useState<Etiqueta>('sin_leer');
  const [camara, setCamara] = useState<'etiqueta' | 'incidencia' | null>(null);
  /** Which of the other dates the label being read is for. */
  const deLote = useRef<string | null>(null);
  const [oyendo, setOyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const sinLote = faltaLote(inicial);

  const cambiar = (c: Partial<Linea>) => setL((x) => ({ ...x, ...c }));
  const corregida = (c: Partial<Linea>) => cambiar({ ...c, corregida: !nueva });
  const contar = (contado: number | null) => {
    setTocada(true);
    cambiar({ contado, danado: Math.min(l.danado, contado ?? l.danado) });
  };

  // Boxes with another date than the first.
  const lotes = l.lotes ?? [];
  const enLote = (id: string, c: Partial<LoteLinea>) => setL((x) => ({ ...x, lotes: (x.lotes ?? []).map((y) => (y.id === id ? { ...y, ...c } : y)) }));
  const otras = lotes.reduce((t, x) => t + (x.cajas ?? 0), 0);
  const deMas = l.contado !== null && otras > l.contado;
  const incompleta = lotes.some((x) => !x.caducidad || !x.cajas);
  const leerEtiqueta = (lote: string | null) => {
    deLote.current = lote;
    setCamara('etiqueta');
  };

  const index = entrega.lineas.findIndex((x) => x.id === l.id);
  const diff = visto && l.contado !== null ? l.contado - l.esperado : 0;
  const coste = costeCaja(l);
  const pendiente =
    peticion?.tipo === 'caducidad' ? !l.caducidad || faltaLote(l) : peticion?.tipo === 'foto' ? !fotos.some((f) => f.tipo === 'incidencia') : false;

  const conFoto = async (foto: Blob | null) => {
    const tipo = camara!;
    setCamara(null);
    if (foto) {
      const ref: FotoRef = await fuente.guardarFoto(foto, tipo, l.id);
      await fuente.editar(entrega.id, (e) => ({ fotos: [...e.fotos, ref] }));
    }
    if (tipo !== 'etiqueta') return;
    const lote = deLote.current;
    setEtiqueta('leyendo');
    try {
      const r = await fuente.leerEtiqueta(foto, l.nombre);
      if (lote) enLote(lote, { ...(r.lote && { lote: r.lote }), ...(r.caducidad && { caducidad: r.caducidad }) });
      else setL((x) => ({ ...x, ean: r.ean || x.ean, lote: r.lote || x.lote, caducidad: r.caducidad ?? x.caducidad }));
      setEtiqueta(r.caducidad ? 'leida' : 'ilegible');
    } catch (e) {
      setEtiqueta(e instanceof ErrorLectura && e.fallo === 'sin_conexion' ? 'sin_conexion' : 'ilegible');
    }
  };

  const conVoz = async (audio: Blob) => {
    setOyendo(true);
    setAviso(null);
    try {
      const r = await fuente.leerConteo(audio, l.nombre);
      setTocada(true);
      cambiar(r);
    } catch (e) {
      setAviso(
        e instanceof ErrorLectura && e.fallo === 'sin_conexion'
          ? 'Sin conexión no puedo escucharte. Escribe la cantidad.'
          : 'No te he entendido. Repítelo o escribe la cantidad.',
      );
    }
    setOyendo(false);
  };

  const guardar = () => {
    // Right first time: nothing else to look at. Otherwise show the difference once.
    if (!visto && l.contado !== l.esperado) {
      primera.current = l.contado;
      setVisto(true);
      return;
    }
    if (palets !== entrega.palets) void fuente.editar(entrega.id, () => ({ palets }));
    // A figure changed after seeing the expected one is no longer a blind count.
    const aCiegas = ciegas ? !visto || primera.current === l.contado : l.modo === 'ciegas' && l.contado === inicial.contado;
    onSave({ ...l, modo: aCiegas ? 'ciegas' : 'manual' });
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title={nueva ? 'Línea nueva' : `Línea ${index + 1} de ${entrega.lineas.length}`}
        sub={[entrega.numero, entrega.proveedor].filter(Boolean).join(' · ')}
        right={
          <IconButton
            onClick={onToggleFlag}
            label="Marcar para el responsable"
            pressed={entrega.marcada}
            color={entrega.marcada ? 'var(--destructive)' : 'var(--muted-foreground)'}
          >
            <IconFlag />
          </IconButton>
        }
      />

      <Body>
        {peticion && (
          <Aviso
            titulo={PIDE[peticion.tipo]}
            accion={
              pendiente && (
                <Button
                  onClick={() => (peticion.tipo === 'caducidad' ? leerEtiqueta(null) : setCamara('incidencia'))}
                  style={{ height: 44, padding: '0 14px', fontSize: 14, flexShrink: 0 }}
                >
                  Hacer foto
                </Button>
              )
            }
          >
            {peticion.motivo}
          </Aviso>
        )}

        {corregir ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Campo label="Producto" value={l.nombre} onChange={(nombre) => corregida({ nombre })} />
            <StepperRow label="Cajas en el albarán" value={l.esperado} onChange={(n) => corregida({ esperado: n ?? 0, ...(tocada ? {} : { contado: n }) })} />
            <Campo
              label="Importe de la línea (€)"
              inputMode="decimal"
              value={importe}
              onChange={(t) => {
                setImporte(t);
                corregida({ importe: aNumero(t) });
              }}
            />
          </div>
        ) : (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: RADIUS,
              background: 'var(--card)',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              {etiquetaFoto ? <Foto foto={etiquetaFoto} alt="Etiqueta" /> : <PedirFoto onClick={() => leerEtiqueta(null)} label="Fotografiar la etiqueta" size={64} />}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ font: '400 19px/1.2 var(--font-heading)', color: 'var(--foreground)', textWrap: 'pretty' }}>
                  {l.nombre}
                </div>
                <div style={SMALL}>{l.ean ? `EAN ${l.ean}` : 'Sin EAN'}</div>
                <div style={SMALL}>{l.lote ? `Lote ${l.lote}` : 'Sin lote'}</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
              {[
                ['Esperado', visto ? cajasN(l.esperado) : 'Tras contar'],
                ['Uds/caja', l.uds_caja ? String(l.uds_caja) : '–'],
                ['Caducidad', cadTexto(l.caducidad) || '–'],
              ].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={SMALL}>{k}</div>
                  <div style={{ font: '600 15px/1.2 var(--font-mono)', color: 'var(--foreground)' }}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div
                  style={{
                    font: '600 13px/1.35 var(--font-sans)',
                    color: etiqueta === 'leida' ? 'var(--primary)' : etiqueta === 'ilegible' || etiqueta === 'sin_conexion' ? 'var(--destructive)' : 'var(--foreground)',
                  }}
                >
                  {ESTADO[etiqueta][0]}
                </div>
                <div style={SMALL}>{ESTADO[etiqueta][1]}</div>
              </div>
              {etiquetaFoto && etiqueta !== 'leyendo' && <LinkButton onClick={() => leerEtiqueta(null)}>Repetir</LinkButton>}
            </div>
          </div>
        )}
        {(corregir || peticion?.tipo === 'caducidad' || etiqueta === 'ilegible' || etiqueta === 'sin_conexion') && (
          <Campo label="Caducidad" type="date" value={l.caducidad ?? ''} onChange={(v) => cambiar({ caducidad: v || null })} />
        )}
        {(corregir || sinLote || peticion?.tipo === 'caducidad' || etiqueta === 'ilegible' || etiqueta === 'sin_conexion') && (
          <Campo label="Lote (opcional)" value={l.lote} onChange={(t) => cambiar({ lote: t.slice(0, 40) })} />
        )}

        {(l.caducidad || lotes.length > 0) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lotes.map((x) => (
              <div key={x.id} style={{ padding: 14, border: `1px solid ${deMas ? 'var(--destructive)' : 'var(--border)'}`, borderRadius: RADIUS, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SectionTitle right={<LinkButton onClick={() => cambiar({ lotes: lotes.filter((y) => y.id !== x.id) })}>Quitar</LinkButton>}>Con otra fecha{x.lote && ` · ${x.lote}`}</SectionTitle>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Campo label="Su caducidad" type="date" value={x.caducidad ?? ''} onChange={(v) => enLote(x.id, { caducidad: v || null })} />
                  </div>
                  <PedirFoto onClick={() => leerEtiqueta(x.id)} label="Fotografiar esta etiqueta" size={56} />
                </div>
                <StepperRow label="Cajas con esa fecha" hint={l.caducidad && l.contado !== null && !deMas ? `quedan ${cajasN(l.contado - otras)} con ${cadTexto(l.caducidad)}` : 'del total recibido'} value={x.cajas} onChange={(cajas) => enLote(x.id, { cajas })} alert={deMas} />
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <LinkButton onClick={() => cambiar({ lotes: [...lotes, { id: crypto.randomUUID(), lote: '', caducidad: null, cajas: null }] })}>Hay cajas con otra fecha</LinkButton>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle
            right={
              // The demo has nobody listening.
              !fuente.demo && (
                <BotonVoz ocupado={oyendo} onAudio={(b) => void conVoz(b)} onFallo={() => setAviso('No hay acceso al micrófono.')}>
                  Decirlo
                </BotonVoz>
              )
            }
          >
            Cantidad real recibida
          </SectionTitle>
          {aviso && <Aviso titulo={aviso} />}
          <StepperRow
            label="Cajas"
            hint={visto ? `albarán: ${l.esperado}` : 'todas, también las dañadas'}
            value={l.contado}
            onChange={contar}
            alert={diff !== 0}
          />
          {!!l.uds_caja && l.contado !== null && (
            <StepperRow
              label="Unidades"
              hint={`calculado: ${l.contado} × ${l.uds_caja}`}
              value={l.contado * l.uds_caja}
              onChange={(n) => contar(Math.max(0, l.contado! + ((n ?? 0) > l.contado! * l.uds_caja! ? 1 : -1)))}
              escribir={false}
            />
          )}
        </div>

        {visto && conIncidencia(l) && (
          <UI.Alert variant="destructive" style={{ fontSize: 13, padding: '12px 14px' }}>
            <IconWarning />
            <UI.AlertTitle>
              {[
                diff < 0 && `${diff === -1 ? 'Falta' : 'Faltan'} ${cajasN(-diff)} frente al albarán`,
                diff > 0 && `${diff === 1 ? 'Sobra' : 'Sobran'} ${cajasN(diff)} frente al albarán`,
                l.danado > 0 && `${cajasN(l.danado)} con rotura`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </UI.AlertTitle>
            <UI.AlertDescription>
              {(diff < 0 || l.danado > 0) && coste !== null && `Son ${euros((Math.max(0, -diff) + l.danado) * coste)}. `}
              {diff !== 0 && 'Al guardar queda en Revisar para confirmarla. '}
              {diff < 0 && !l.danado && 'Si han venido dañadas, cuéntalas y regístralas como rotura.'}
            </UI.AlertDescription>
          </UI.Alert>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Fotos del producto</SectionTitle>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {fotos
              .filter((f) => f.tipo !== 'etiqueta')
              .map((f) => (
                <Foto key={f.id} foto={f} alt="Foto del producto" size={78} />
              ))}
            <PedirFoto onClick={() => setCamara('incidencia')} label="Fotografiar el producto" />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Palets del albarán</SectionTitle>
          <StepperRow label="Palets" hint="una vez por albarán" value={palets} onChange={(n) => setPalets(n === null ? null : Math.round(n))} />
        </div>
        {!corregir && visto && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <LinkButton onClick={() => setCorregir(true)}>El albarán está mal leído</LinkButton>
          </div>
        )}
      </Body>

      <Footer>
        {!nueva && (
          <Button onClick={() => onRotura(tocada && visto && !incompleta && !deMas ? { ...l, modo: 'manual' } : { ...inicial, ean: l.ean, lote: l.lote, caducidad: l.caducidad, lotes: lotes.filter((x) => x.caducidad && x.cajas) })} variant="dangerOutline" icon={<IconRotura size={22} />}>
            Rotura
          </Button>
        )}
        <Button onClick={guardar} disabled={l.contado === null || incompleta || deMas || !l.nombre.trim() || etiqueta === 'leyendo' || oyendo} style={{ flex: 1 }}>
          {!visto ? 'Comprobar' : diff === 0 ? 'Guardar línea' : 'Guardar con incidencia'}
        </Button>
      </Footer>
      {camara && (
        <Camera
          mode={camara}
          title={l.nombre}
          subtitle={nueva ? 'Línea nueva' : `Línea ${index + 1} de ${entrega.lineas.length}`}
          onBack={() => setCamara(null)}
          onShoot={(b) => void conFoto(b)}
        />
      )}
    </div>
  );
}
