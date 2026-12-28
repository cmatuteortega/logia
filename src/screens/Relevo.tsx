import { useState } from 'react';
import Header from '../components/Header';
import { Aviso, Body, BotonVoz, Button, CampoLargo, Estado, Footer, RADIUS, SectionTitle, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { diaTexto, hora, relevosNuevos } from '../datos/logica';

const MAX = 600;

type Props = {
  /** What Alba understood. */
  inicial?: string;
  onBack: () => void;
  onVisto: (ids: string[]) => void;
  onSave: (texto: string) => void;
};

/** What one shift tells the next: the last ones left, and a new one. */
export default function Relevo({ inicial = '', onBack, onVisto, onSave }: Props) {
  const { datos, usuario, transcribir } = useFuente();
  const [texto, setTexto] = useState(inicial);
  const [oyendo, setOyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const nuevos = relevosNuevos(datos, usuario);
  const notas = datos.relevos.filter((r) => r.tienda_id === usuario.tienda_id).sort((a, b) => b.ocurrido_at.localeCompare(a.ocurrido_at)).slice(0, 12);

  const conVoz = async (audio: Blob) => {
    setOyendo(true);
    setAviso(null);
    try {
      const t = await transcribir!(audio);
      setTexto((x) => [x.trim(), t].filter(Boolean).join(' ').slice(0, MAX));
    } catch {
      setAviso('No he podido escucharte. Escríbelo.');
    }
    setOyendo(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Relevo" sub="Lo que un turno le cuenta al siguiente" />
      <Body>
        {nuevos.length > 0 && (
          <Button onClick={() => onVisto(nuevos.map((r) => r.id))}>{nuevos.length === 1 ? 'Enterado' : `Enterado de las ${nuevos.length}`}</Button>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Últimas notas</SectionTitle>
          {notas.map((r) => {
            const sinLeer = nuevos.includes(r);
            return (
              <div
                key={r.id}
                style={{ padding: '12px 14px', borderRadius: RADIUS, border: `1px solid ${sinLeer ? 'var(--primary)' : 'var(--border)'}`, background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div style={{ font: '400 15px/1.45 var(--font-sans)', color: 'var(--foreground)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.texto}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>
                  <span>{datos.personas[r.creado_por] ?? 'Alguien de la tienda'} · {diaTexto(r.ocurrido_at)} {hora(r.ocurrido_at)}</span>
                  <Estado tono={sinLeer ? 'activo' : 'apagado'}>{r.visto_por ? `Vista por ${(datos.personas[r.visto_por] ?? 'alguien').split(' ')[0]}` : sinLeer ? 'Sin leer' : 'Sin leer todavía'}</Estado>
                </div>
              </div>
            );
          })}
          {!notas.length && <Vacio>Nadie ha dejado ninguna nota.</Vacio>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle right={transcribir && <BotonVoz ocupado={oyendo} onAudio={(a) => void conVoz(a)} onFallo={() => setAviso('No hay acceso al micrófono.')}>Decirla</BotonVoz>}>
            Nota nueva
          </SectionTitle>
          {aviso && <Aviso titulo={aviso} />}
          <CampoLargo label="Para el siguiente turno" value={texto} onChange={(t) => setTexto(t.slice(0, MAX))} />
        </div>
      </Body>
      <Footer>
        <Button onClick={() => onSave(texto.trim())} disabled={!texto.trim() || oyendo} variant={nuevos.length ? 'secondary' : 'primary'} style={{ flex: 1 }}>
          Dejar la nota
        </Button>
      </Footer>
    </div>
  );
}
