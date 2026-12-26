import AIInputBar from '../components/AIInputBar';
import { IconBell, IconCuenta, IconEscanearBuscar, IconRecepcionar, IconRevisar, IconRotura } from '../components/icons';
import { ActionRow, Estado, IconButton, LinkButton, ListRow, SectionTitle } from '../components/ui';
import type { FilaRecepcion } from './Recepciones';
import type { Usuario } from '../services/auth';

export type Seccion = 'recepcionar' | 'revisar' | 'roturar' | null;

type Props = {
  usuario: Usuario;
  hoy: FilaRecepcion[];
  notifCount: number;
  revisarCount: number;
  roturaCount: number;
  /** Side menu of the wide layout: the day's list and the chat get their own pane. */
  menu?: boolean;
  seccion?: Seccion;
  showAsk?: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  onMenu: () => void;
  onNotif: () => void;
  onRecepcionar: () => void;
  onRevisar: () => void;
  onRoturar: () => void;
  onRecepciones: () => void;
  onBuscar: () => void;
};

export default function Landing({ menu = false, seccion = null, showAsk = true, ...p }: Props) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', minHeight: 56, padding: '6px 4px 6px 16px', flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <h1 style={{ margin: 0, font: '600 20px/1.1 var(--font-heading)', color: 'var(--foreground)' }}>
            {p.usuario.muelle}
          </h1>
          <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            {p.usuario.nombre} · Alba Fresh
          </div>
        </div>
        <IconButton onClick={p.onNotif} label={`Notificaciones, ${p.notifCount} nuevas`}>
          <IconBell />
          <span
            style={{
              position: 'absolute',
              top: 5,
              right: 4,
              minWidth: 18,
              height: 18,
              boxSizing: 'border-box',
              padding: '0 4px',
              borderRadius: 9,
              background: 'var(--destructive)',
              color: '#fff',
              font: '600 11px/18px var(--font-sans)',
              textAlign: 'center',
            }}
          >
            {p.notifCount}
          </span>
        </IconButton>
        <IconButton onClick={p.onMenu} label="Tu cuenta">
          <IconCuenta />
        </IconButton>
      </div>

      <div className="no-shrink" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 16px 12px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <ActionRow
            primary
            current={seccion === 'recepcionar'}
            onClick={p.onRecepcionar}
            icon={<IconRecepcionar size={28} />}
            title="Recepcionar"
            desc="Foto del albarán"
          />
          <ActionRow
            current={seccion === 'revisar'}
            onClick={p.onRevisar}
            icon={<IconRevisar size={28} />}
            title="Revisar"
            desc="Cantidades y fechas"
            count={p.revisarCount}
            countTono="alerta"
          />
          <ActionRow
            current={seccion === 'roturar'}
            onClick={p.onRoturar}
            icon={<IconRotura size={28} />}
            title="Roturar"
            desc="Balda o conductor"
            count={p.roturaCount}
          />
        </div>

        {!menu && (
          <div style={{ marginTop: 12 }}>
            <SectionTitle right={<LinkButton onClick={p.onRecepciones}>Ver todas</LinkButton>}>
              Hoy en el muelle
            </SectionTitle>
            {p.hoy.map((r, i) => (
              <ListRow
                key={r.albaran}
                onClick={r.onOpen}
                title={r.proveedor}
                sub={`${r.albaran} · ${r.detalle}`}
                right={
                  <Estado tono={r.tono} meta={r.hora}>
                    {r.estado}
                  </Estado>
                }
                last={i === p.hoy.length - 1}
              />
            ))}
          </div>
        )}
      </div>

      {showAsk && (
        <div style={{ padding: '10px 16px 16px', display: 'flex', gap: 10, flexShrink: 0 }}>
          <AIInputBar value={p.draft} onChange={p.onDraft} onSend={p.onSend} leadingIcon />
          <IconButton
            onClick={p.onBuscar}
            label="Buscar o escanear un producto"
            style={{ width: 56, height: 56, border: '1px solid var(--border)', background: 'var(--card)' }}
          >
            <IconEscanearBuscar size={26} />
          </IconButton>
        </div>
      )}
    </div>
  );
}
