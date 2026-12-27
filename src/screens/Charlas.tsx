import { useState } from 'react';
import Header from '../components/Header';
import { IconBorrar, IconBuscar, IconFijar, IconNuevaConversacion } from '../components/icons';
import { Body, IconButton, LinkButton, ListRow, RADIUS, SectionTitle, Vacio } from '../components/ui';
import { agrupar, GUARDA_DIAS, type Charla } from '../datos/charlas';
import { diaTexto, esHoy, hora } from '../datos/logica';

type Props = {
  charlas: Charla[];
  onAbrir: (id: string) => void;
  onNueva: () => void;
  onFijar: (id: string) => void;
  onBorrar: (ids: string[]) => void;
  onBack: () => void;
};

/** With a handful, looking at them is quicker than searching. */
const CON_BUSCADOR = 6;
const TODAS = 'todas';

/** Past conversations with Alba, to go back to any of them. */
export default function Charlas({ charlas, onAbrir, onNueva, onFijar, onBorrar, onBack }: Props) {
  const [busca, setBusca] = useState('');
  /** What is about to be deleted, waiting for a second tap. */
  const [seguro, setSeguro] = useState<string | null>(null);
  const grupos = agrupar(charlas, busca, Date.now());
  const sueltas = charlas.filter((c) => !c.fijada).map((c) => c.id);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title="Conversaciones"
        sub="Solo están en este móvil"
        right={
          <IconButton onClick={onNueva} label="Conversación nueva">
            <IconNuevaConversacion size={22} />
          </IconButton>
        }
      />
      <Body>
        {charlas.length > CON_BUSCADOR && (
          <label
            style={{
              display: 'flex', alignItems: 'center', gap: 10, height: 48, boxSizing: 'border-box', padding: '0 14px',
              border: '1px solid var(--border)', borderRadius: RADIUS, color: 'var(--muted-foreground)',
            }}
          >
            <IconBuscar size={20} />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar en las conversaciones"
              placeholder="Buscar en las conversaciones"
              autoComplete="off"
              style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', font: '400 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}
            />
          </label>
        )}
        {!charlas.length && <Vacio>Todavía no has hablado con Alba.</Vacio>}
        {!!charlas.length && !grupos.length && <Vacio>{`No hay nada con «${busca.trim()}».`}</Vacio>}
        {grupos.map((g) => (
          <div key={g.nombre}>
            <SectionTitle>{g.nombre}</SectionTitle>
            {g.charlas.map((c, i) => (
              <ListRow
                key={c.id}
                title={c.titulo}
                sub={`${esHoy(c.tocada_at) ? hora(c.tocada_at) : diaTexto(c.tocada_at)} · ${c.turnos.filter((t) => t.role === 'user').length === 1 ? '1 pregunta' : `${c.turnos.filter((t) => t.role === 'user').length} preguntas`}`}
                onClick={() => onAbrir(c.id)}
                chevron={false}
                last={i === g.charlas.length - 1}
                action={
                  seguro === c.id ? (
                    <LinkButton onClick={() => onBorrar([c.id])}>¿Borrar?</LinkButton>
                  ) : (
                    <span style={{ display: 'flex', flexShrink: 0, marginRight: -8 }}>
                      <IconButton onClick={() => onFijar(c.id)} label={`Fijar «${c.titulo}»`} pressed={c.fijada} color={c.fijada ? 'var(--primary)' : 'var(--muted-foreground)'} style={{ width: 44 }}>
                        <IconFijar size={19} />
                      </IconButton>
                      <IconButton onClick={() => setSeguro(c.id)} label={`Borrar «${c.titulo}»`} color="var(--muted-foreground)" style={{ width: 44 }}>
                        <IconBorrar size={19} />
                      </IconButton>
                    </span>
                  )
                }
              />
            ))}
          </div>
        ))}
        {!!charlas.length && (
          <div style={{ font: '400 13px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            {`Se borran solas a los ${GUARDA_DIAS} días sin usarlas. Las fijadas se quedan.`}
            {sueltas.length > 1 && !busca && (
              <LinkButton onClick={() => (seguro === TODAS ? (onBorrar(sueltas), setSeguro(null)) : setSeguro(TODAS))}>
                {seguro === TODAS ? `¿Borrar ${sueltas.length}? No se pueden recuperar` : 'Borrar todas menos las fijadas'}
              </LinkButton>
            )}
          </div>
        )}
      </Body>
    </div>
  );
}
