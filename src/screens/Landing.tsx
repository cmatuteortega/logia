import AIInputBar from '../components/AIInputBar';
import { IconAjustes, IconBell, IconChevronRight, IconControles, IconCuenta, IconEscanearBuscar, IconRecepcionar, IconResumen, IconRevisar, IconRotura } from '../components/icons';
import { ActionRow, Vacio, Cifras, Estado, IconButton, LinkButton, ListRow, SectionTitle, TONO } from '../components/ui';
import type { Aviso } from '../datos/logica';
import { euro } from './Semana';
import type { FilaRecepcion } from './Recepciones';
import type { Usuario } from '../datos/tipos';

export type Seccion = 'recepcionar' | 'revisar' | 'roturar' | 'controles' | 'historico' | null;

type Props = {
  usuario: Usuario;
  /** Whether anything on this phone has not reached the server yet. */
  envio: { texto: string; alerta: boolean } | null;
  hoy: FilaRecepcion[];
  /** What somebody has to do something about, the most pressing first. */
  ahora: Aviso[];
  onAhora: (a: Aviso) => void;
  /** This week. Only for whoever runs the chain. */
  cifras?: { por_cobrar: number; cobrado: number; tirado: number; salvado: number };
  onResumen: () => void;
  onRelevo: () => void;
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
  /** Missing in a store that has none. */
  onControles?: () => void;
  controlesCount: number;
  /** Only for whoever runs the chain. */
  onHistorico?: () => void;
  onBuscar: () => void;
};

/** Few on purpose: a long list on the first screen is a list nobody reads. */
const A_LA_VISTA = 3;

export default function Landing({ menu = false, seccion = null, showAsk = true, ...p }: Props) {
  const enTienda = !!p.usuario.tienda_id;
  const mas = p.ahora.length - A_LA_VISTA;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', minHeight: 56, padding: '6px 4px 6px 16px', flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <h1 style={{ margin: 0, font: '400 23px/1.1 var(--font-heading)', color: 'var(--foreground)' }}>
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
          {p.cifras && (
            <button
              type="button"
              onClick={p.onResumen}
              className="press-ghost"
              aria-label="Resumen de la semana"
              style={{ appearance: 'none', width: '100%', boxSizing: 'border-box', margin: 0, padding: 14, border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', color: 'inherit', textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>
                Esta semana
                <IconChevronRight size={20} />
              </span>
              <Cifras items={[{ label: 'Por cobrar', value: euro(p.cifras.por_cobrar) }, { label: 'Cobrado', value: euro(p.cifras.cobrado) }]} />
              <Cifras items={[{ label: 'Tirado', value: euro(p.cifras.tirado) }, { label: 'Salvado al rebajar', value: euro(p.cifras.salvado) }]} />
            </button>
          )}
          {p.usuario.tienda_id && <ActionRow
            primary
            current={seccion === 'recepcionar'}
            onClick={p.onRecepcionar}
            icon={<IconRecepcionar size={28} />}
            title="Recepcionar"
            desc="Foto del albarán"
          />}
          <div style={{ padding: '4px 0' }}>
            <SectionTitle right={enTienda && <LinkButton onClick={p.onRelevo}>Dejar una nota</LinkButton>}>{enTienda ? '¿Qué hago ahora?' : 'Necesita tu decisión'}</SectionTitle>
            {p.ahora.slice(0, A_LA_VISTA).map((a, i, vistos) => (
              <ListRow
                key={a.id}
                onClick={() => p.onAhora(a)}
                lead={<span style={{ width: 8, height: 8, borderRadius: 4, background: TONO[a.tono], flexShrink: 0 }} />}
                title={a.titulo}
                sub={a.texto}
                last={i === vistos.length - 1}
              />
            ))}
            {mas > 0 && <LinkButton onClick={p.onNotif}>{mas === 1 ? 'Y una cosa más' : `Y ${mas} cosas más`}</LinkButton>}
            {!p.ahora.length && <Vacio>Nada pendiente.</Vacio>}
          </div>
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
          {p.onControles && (
            <ActionRow
              current={seccion === 'controles'}
              onClick={p.onControles}
              icon={<IconControles size={28} />}
              title="Controles"
              desc="Temperaturas, limpieza y lo demás del APPCC"
              count={p.controlesCount}
            />
          )}
          {p.onHistorico && (
            <ActionRow
              current={seccion === 'historico'}
              onClick={p.onHistorico}
              icon={<IconResumen size={28} />}
              title="Histórico y datos"
              desc="Entregas, cifras y descargas"
            />
          )}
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
