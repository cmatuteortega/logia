import { useState } from 'react';
import { ACCIONES_CONTROL, limiteTexto } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { Aviso, Body, Button, Campo, Dato, Footer, Foto, FotoGrande, LinkButton, SectionTitle } from '../components/ui';
import { anteriores, controlDe, sinMirar, valorTexto } from '../datos/controles';
import { useFuente } from '../datos/fuente';
import { diaLargo, hora } from '../datos/logica';
import { diaMadrid } from '../datos/dias';
import type { FotoRef, Registro as TRegistro } from '../datos/tipos';

type Props = {
  registro: TRegistro;
  onBack: () => void;
  /** Missing when it is somebody else's. */
  onCorregir?: () => void;
  /** Measures the same thing again. */
  onRepetir?: () => void;
  /** Only for whoever runs the store, and never on their own. */
  onMirado?: (nota: string) => void;
  onRecepcion: (id: string) => void;
};

/** A record with everything that has happened to it. */
export default function Registro({ registro: r, onBack, onCorregir, onRepetir, onMirado, onRecepcion }: Props) {
  const { datos } = useFuente();
  const [nota, setNota] = useState('');
  const [grande, setGrande] = useState<FotoRef | null>(null);
  const c = controlDe(datos, r);
  if (!c) return null;
  const antes = anteriores(datos.registros, r);
  const primero = antes.at(-1) ?? r;
  const persona = (id: string | null) => (id && datos.personas[id]) || 'alguien de la tienda';
  const cuando = (iso: string) => `${diaLargo(iso)} a las ${hora(iso)}`;
  const mirar = onMirado && sinMirar(datos.registros, r);
  const tarde = r.recibido_at && !r.corrige && diaMadrid(r.recibido_at) !== diaMadrid(r.ocurrido_at);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={c.nombre} sub={[Object.keys(datos.tiendas).length > 1 && datos.tiendas[r.tienda_id], cuando(r.ocurrido_at)].filter(Boolean).join(' · ')} />
      <Body>
        <div style={{ font: '600 40px/1.1 var(--font-mono)', color: r.bien ? 'var(--foreground)' : 'var(--destructive)' }}>{valorTexto(c, r)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          {limiteTexto(c) && <Dato label="Límite ese día">{limiteTexto(c)}</Dato>}
          <Dato label="Lo anotó">{persona(primero.creado_por)}</Dato>
          {r.accion && <Dato label="Qué se hizo">{ACCIONES_CONTROL[r.accion]}</Dato>}
        </div>
        {r.nota && <Dato label={r.corrige ? 'Por qué se corrigió' : 'Nota'}>{r.nota}</Dato>}
        {r.entrega_id && <LinkButton onClick={() => onRecepcion(r.entrega_id!)}>Ver la entrega</LinkButton>}
        {tarde && <Aviso titulo={`Llegó al servidor el ${cuando(r.recibido_at!)}`}>El móvil estaba sin cobertura cuando se anotó.</Aviso>}
        {antes.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>Antes ponía</SectionTitle>
            {antes.map((x) => (
              <Dato key={x.id} label={`${persona(x.creado_por)}${x.nota ? ` · ${x.nota}` : ''}`}>
                <s>{valorTexto(c, x)}</s>
              </Dato>
            ))}
            <Dato label="Corregido por">
              {persona(r.creado_por)}
              {r.recibido_at && `, ${cuando(r.recibido_at)}`}
            </Dato>
          </div>
        )}
        {[r, ...antes].some((x) => x.fotos?.length) && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[r, ...antes].flatMap((x) => x.fotos ?? []).map((f) => (
              <button key={f.id} type="button" onClick={() => setGrande(f)} aria-label="Ampliar: Foto del control" style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer' }}>
                <Foto foto={f} alt="Foto del control" size={104} />
              </button>
            ))}
          </div>
        )}
        {r.revisado_at && (
          <Aviso titulo={`Mirado por ${persona(r.revisado_por)}`}>
            {cuando(r.revisado_at)}
            {r.revision && ` · ${r.revision}`}
          </Aviso>
        )}
        {mirar && <Campo label="Qué has comprobado (opcional)" value={nota} onChange={(t) => setNota(t.slice(0, 600))} />}
        {!mirar && sinMirar(datos.registros, r) && <Aviso titulo="Falta que lo mire el encargado o la oficina" />}
      </Body>
      {(onCorregir || onRepetir || mirar) && (
        <Footer>
          {onCorregir && (
            <Button onClick={onCorregir} variant="secondary" style={{ flex: mirar || onRepetir ? undefined : 1 }}>
              Corregir
            </Button>
          )}
          {mirar ? (
            <Button onClick={() => onMirado(nota.trim())} style={{ flex: 1 }}>
              Lo he mirado
            </Button>
          ) : (
            onRepetir && (
              <Button onClick={onRepetir} variant={r.bien ? 'secondary' : 'primary'} style={{ flex: 1 }}>
                Anotar otra vez
              </Button>
            )
          )}
        </Footer>
      )}
      {grande && <FotoGrande foto={grande} onCerrar={() => setGrande(null)} />}
    </div>
  );
}
