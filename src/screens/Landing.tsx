import AIInputBar from '../components/AIInputBar';
import { IconAjustes, IconBell, IconCuenta, IconEscanearBuscar, IconRecepcionar, IconRevisar, IconRotura } from '../components/icons';
import { ActionRow, Vacio, Estado, IconButton, LinkButton, ListRow, SectionTitle } from '../components/ui';
import type { FilaRecepcion } from './Recepciones';
import type { Usuario } from '../datos/tipos';

export type Seccion = 'recepcionar' | 'revisar' | 'roturar' | null;

type Props = {
  usuario: Usuario;
  /** Whether anything on this phone has not reached the server yet. */
  envio: { texto: string; alerta: boolean } | null;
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
  /** Only for whoever runs the chain. */
  onAjustes?: () => void;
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
            {p.usuario.tienda}
          </h1>
          <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>
            {p.usuario.nombre} · {p.usuario.cadena}
            {p.envio && <span style={{ color: p.envio.alerta ? 'var(--destructive)' : undefined }}> · {p.envio.texto}</span>}
          </div>
        </div>
        {p.onAjustes && (
          <IconButton onClick={p.onAjustes} label="Ajustes">
            <IconAjustes />
          </IconButton>
        )}
        <IconButton onClick={p.onNotif} label={`Notificaciones, ${p.notifCount} nuevas`}>
          <IconBell />
          {p.notifCount > 0 && <span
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
          </span>}
        </IconButton>
        <IconButton onClick={p.onMenu} label="Tu cuenta">
          <IconCuenta />
        </IconButton>
      </div>

      <div className="no-shrink" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 16px 12px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {p.usuario.tienda_id && <ActionRow
            primary
            current={seccion === 'recepcionar'}
            onClick={p.onRecepcionar}
            icon={<IconRecepcionar size={28} />}
            title="Recepcionar"
            desc="Foto del albarán"
          />}
          <ActionRow
            current={seccion === 'revisar'}
            onClick={p.onRevisar}
            icon={<IconRevisar size={28} />}
            title="Revisar"
            desc={p.usuario.oficina ? 'Cantidades, fechas y reclamaciones' : 'Cantidades y fechas'}
            count={p.revisarCount}
            countTono="alerta"
          />
          <ActionRow
            current={seccion === 'roturar'}
            onClick={p.onRoturar}
            icon={<IconRotura size={28} />}
            title={p.usuario.tienda_id ? 'Roturar' : 'Roturas'}
            desc={p.usuario.tienda_id ? 'Balda, conductor o merma' : 'Por aprobar'}
            count={p.roturaCount}
          />
        </div>

        {!menu && (
          <div style={{ marginTop: 12 }}>
            <SectionTitle right={<LinkButton onClick={p.onRecepciones}>Ver todas</LinkButton>}>
              {p.usuario.tienda_id ? 'Hoy en el muelle' : 'Hoy en las tiendas'}
            </SectionTitle>
            {p.hoy.map((r, i) => (
              <ListRow
                key={r.id}
                onClick={r.onOpen}
                title={r.proveedor}
                sub={[r.albaran, r.detalle].filter(Boolean).join(' · ')}
                right={
                  <Estado tono={r.tono} meta={r.hora}>
                    {r.estado}
                  </Estado>
                }
                last={i === p.hoy.length - 1}
              />
            ))}
            {!p.hoy.length && <Vacio>Todavía no ha entrado nada hoy.</Vacio>}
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
