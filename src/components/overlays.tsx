import { useState } from 'react';
import UI from '../ds';
import { IconCheck, IconChevronRight, IconLogout } from './icons';
import { Aviso as Recuadro, Button, Desplegable, LinkButton, ListRow, RADIUS, SectionTitle, TONO, Vacio } from './ui';
import { useFuente } from '../datos/fuente';
import { useAtras } from '../hooks/useAtras';
import { cosasN, type Aviso } from '../datos/logica';
import type { Usuario } from '../datos/tipos';

/** Width of the side menu in the wide layout. */
export const MENU_WIDTH = 380;

const SCRIM = {
  position: 'absolute' as const,
  inset: 0,
  background: 'rgba(16,41,30,.45)',
  zIndex: 40,
};

const MENU_ROW = {
  width: '100%',
  height: 48,
  display: 'flex',
  alignItems: 'center',
  padding: '0 12px',
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  font: '500 15px var(--font-sans)',
  color: 'var(--foreground)',
  cursor: 'pointer',
};

const HORAS = [6, 7, 8, 9, 10, 12, 14, 16];

/** What the phone says by itself when nobody has the app open. */
function Recordatorios() {
  const { recordatorios: r } = useFuente();
  const [negado, setNegado] = useState(false);
  if (!r) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
      <SectionTitle>Avisarme con la app cerrada</SectionTitle>
      <Desplegable
        label="Avisarme con la app cerrada"
        value={r.hora === null ? 'no' : String(r.hora)}
        onChange={(v) => void r.poner(v === 'no' ? null : Number(v)).then((ok) => setNegado(!ok))}
        options={[{ value: 'no', label: 'No avisarme' }, ...HORAS.map((h) => ({ value: String(h), label: `A las ${h}:00` }))]}
      />
      <div style={{ font: '400 13px/1.4 var(--font-sans)', color: negado ? 'var(--destructive)' : 'var(--muted-foreground)' }}>
        {negado ? 'Android no lo permite: actívalo en los ajustes del móvil, en Notificaciones.' : 'Lo que caduca o hay que retirar ese día, con lo que este móvil sabía la última vez que abriste la app.'}
      </div>
    </div>
  );
}

export function NotifSheet({
  avisos,
  leidos,
  wide,
  onAbrir,
  onLeer,
  onClose,
}: {
  avisos: Aviso[];
  leidos: Set<string>;
  wide: boolean;
  onAbrir: (a: Aviso) => void;
  onLeer: () => void;
  onClose: () => void;
}) {
  useAtras(onClose);
  return (
    <div
      onClick={onClose}
      style={{
        ...SCRIM,
        display: 'flex',
        justifyContent: wide ? 'flex-start' : 'center',
        alignItems: wide ? 'flex-start' : 'flex-end',
        padding: wide ? 16 : 0,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: wide ? 440 : 720,
          maxHeight: '100%',
          overflowY: 'auto',
          background: 'var(--card)',
          borderRadius: wide ? RADIUS : `${RADIUS}px ${RADIUS}px 0 0`,
          padding: '8px 16px 16px',
          display: 'flex',
          flexDirection: 'column',
          animation: 'up .22s ease-out',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <div style={{ font: '400 20px/1.15 var(--font-heading)', color: 'var(--foreground)' }}>Notificaciones</div>
          {avisos.some((a) => !leidos.has(a.id)) && <LinkButton onClick={onLeer}>Marcar leídas</LinkButton>}
        </div>
        {avisos.map((n, i) => (
          <ListRow
            key={n.id}
            onClick={() => onAbrir(n)}
            lead={<span style={{ width: 8, height: 8, borderRadius: 4, background: leidos.has(n.id) ? 'transparent' : TONO[n.tono], flexShrink: 0 }} />}
            title={n.titulo}
            sub={n.texto}
            right={<span style={{ font: '400 13px/1.2 var(--font-mono)', color: 'var(--muted-foreground)' }}>{n.hora}</span>}
            last={i === avisos.length - 1}
          />
        ))}
        {!avisos.length && <Vacio>No hay nada pendiente.</Vacio>}
        <Recordatorios />
        <Button onClick={onClose} variant="secondary" style={{ marginTop: 10, flexShrink: 0 }}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}

export function MenuSheet({
  usuario,
  wide,
  onClose,
  onLogout,
  onCola,
  pending,
}: {
  usuario: Usuario;
  wide: boolean;
  onClose: () => void;
  onLogout: () => void;
  onCola: () => void;
  /** What is still only on this phone. */
  pending: number;
}) {
  const [saliendo, setSaliendo] = useState(false);
  useAtras(onClose);
  return (
    <div
      onClick={onClose}
      style={{ ...SCRIM, padding: '62px 16px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}
    >
      {/* Follows the account button: right edge of the menu, or of the centred column. */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 272,
          marginLeft: wide ? MENU_WIDTH - 272 - 32 : 'auto',
          marginRight: wide ? 'auto' : 'max(0px, calc((100% - 688px) / 2))',
          background: 'var(--popover)',
          border: '1px solid var(--border)',
          borderRadius: RADIUS,
          padding: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          boxShadow: '0 18px 40px -14px rgba(0,0,0,.4)',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ padding: '10px 12px 8px', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{usuario.nombre}</div>
          <div style={{ font: '400 13px/1.2 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            {usuario.cargo} · {usuario.tienda}
          </div>
        </div>
        <UI.Separator />
        {pending > 0 && (
          <>
            <button type="button" onClick={onCola} className="press-ghost" style={{ ...MENU_ROW, justifyContent: 'space-between' }}>
              {cosasN(pending)} por enviar
              <IconChevronRight size={18} />
            </button>
            <UI.Separator />
          </>
        )}
        {saliendo && pending > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
            <Recuadro tono="alerta" titulo={`${pending === 1 ? 'Queda' : 'Quedan'} ${cosasN(pending)} por enviar`}>
              Si cierras sesión no se pierde, pero no se envía hasta que vuelvas a entrar tú en este móvil.
            </Recuadro>
            <Button onClick={() => setSaliendo(false)} variant="secondary">
              Cancelar
            </Button>
            <Button onClick={onLogout} variant="dangerOutline">
              Cerrar sesión igualmente
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => (pending ? setSaliendo(true) : onLogout())}
            className="press-ghost"
            style={{
              ...MENU_ROW,
              gap: 10,
              font: '600 15px var(--font-sans)',
              color: 'var(--destructive)',
            }}
          >
            <IconLogout size={20} />
            Cerrar sesión
          </button>
        )}
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div
      role="status"
      style={{
        position: 'absolute',
        maxWidth: 480,
        margin: '0 auto',
        left: 16,
        right: 16,
        // Clear of the footer buttons, which stay usable while it shows.
        bottom: 96,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: 14,
        borderRadius: RADIUS,
        background: 'var(--foreground)',
        color: 'var(--background)',
        animation: 'up .22s ease-out',
      }}
    >
      <div style={{ color: 'var(--chart-1)', flexShrink: 0, display: 'flex' }}>
        <IconCheck size={20} strokeWidth={2.25} />
      </div>
      <div style={{ flex: 1, font: '500 14px/1.35 var(--font-sans)' }}>{message}</div>
    </div>
  );
}
