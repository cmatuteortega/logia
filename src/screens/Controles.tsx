import { useState } from 'react';
import { limiteTexto } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCheck, IconLimpieza, IconTemperatura, IconWarning } from '../components/icons';
import { Body, Button, Desplegable, Estado, Footer, LinkButton, ListRow, Marca, SectionTitle, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { controlDe, controlesDe, faltan, huecosDe, huecosPorDia, porMirar, rondaDe, valen, valorTexto, type Turno } from '../datos/controles';
import { diaSemanaTexto, hoyIso, masDias } from '../datos/dias';
import { diaTexto, esHoy, hora } from '../datos/logica';
import type { Entrega, Registro } from '../datos/tipos';

const ATRAS_DIAS = 7;
const ULTIMOS = 20;

type Props = {
  /** The store being looked at. */
  tienda: string;
  onTienda: (id: string) => void;
  onBack: () => void;
  /** Missing where this person is not standing. */
  onAnotar?: (control: string) => void;
  onRegistro: (id: string) => void;
  /** Missing for whoever does not run the store. */
  onCerrada?: (dia: string) => void;
  onDescargar?: () => void;
  /** Only for the office. */
  onPreparar?: () => void;
};

const mayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

/** What a store has to look at today, what it has written down and what it has not. */
export default function Controles({ tienda, onTienda, onBack, onAnotar, onRegistro, onCerrada, onDescargar, onPreparar }: Props) {
  const { datos, usuario } = useFuente();
  const [todos, setTodos] = useState(false);
  const hoy = hoyIso();
  const ronda = rondaDe(datos, tienda, hoy);
  const deHoy = ronda.filter((t) => t.control.cada === 'dia');
  const largas = ronda.filter((t) => t.control.cada !== 'dia' && faltan(t));
  const mirar = porMirar(datos).filter((r) => r.tienda_id === tienda);
  const huecos = huecosPorDia(huecosDe(datos, tienda, masDias(hoy, -ATRAS_DIAS), masDias(hoy, -1), hoy));
  const suyos = valen(datos.registros.filter((r) => r.tienda_id === tienda)).sort((a, b) => b.ocurrido_at.localeCompare(a.ocurrido_at));
  const ultimos = suyos.slice(0, todos ? undefined : ULTIMOS);
  const hay = controlesDe(datos, tienda).length > 0;
  const tiendas = Object.entries(datos.tiendas).sort((a, b) => a[1].localeCompare(b[1]));
  const quedan = deHoy.filter(faltan).length;

  const icono = (t: Turno) => (t.control.tipo === 'temperatura' ? <IconTemperatura size={22} /> : <IconLimpieza size={22} />);
  const filaTurno = (t: Turno, last: boolean) => {
    const falta = faltan(t);
    const ultimo = t.hechas.at(-1);
    return (
      <ListRow
        key={t.control.id}
        onClick={falta ? onAnotar && (() => onAnotar(t.control.id)) : ultimo && (() => onRegistro(ultimo.id))}
        lead={
          <Marca color={falta ? 'var(--muted-foreground)' : ultimo?.bien ? 'var(--primary)' : 'var(--destructive)'}>
            {falta ? icono(t) : ultimo?.bien ? <IconCheck size={22} strokeWidth={2.25} /> : <IconWarning size={22} />}
          </Marca>
        }
        title={t.control.nombre}
        sub={[mayuscula(limiteTexto(t.control) || (t.control.cada === 'dia' ? 'hoy' : `antes del ${diaSemanaTexto(masDias(t.hasta, 1))}`)), falta > 0 && t.hechas.length > 0 && `${t.hechas.length} de ${t.deben}`].filter(Boolean).join(' · ')}
        right={
          falta ? (
            <Estado tono={t.hasta === hoy && t.control.cada !== 'dia' ? 'alerta' : 'activo'}>{ultimo ? 'Otra vez' : 'Anotar'}</Estado>
          ) : (
            ultimo && <Estado tono={ultimo.bien ? 'apagado' : 'alerta'} meta={hora(ultimo.ocurrido_at)}>{valorTexto(t.control, ultimo)}</Estado>
          )
        }
        last={last}
      />
    );
  };
  const filaRegistro = (r: Registro, last: boolean) => {
    const c = controlDe(datos, r);
    return (
      c && (
        <ListRow
          key={r.id}
          onClick={() => onRegistro(r.id)}
          title={c.nombre}
          sub={[datos.personas[r.creado_por], r.corrige && 'corregido'].filter(Boolean).join(' · ')}
          right={
            <Estado tono={r.bien ? 'apagado' : 'alerta'} meta={`${esHoy(r.ocurrido_at) ? '' : `${diaTexto(r.ocurrido_at)} `}${hora(r.ocurrido_at)}`}>
              {valorTexto(c, r)}
            </Estado>
          }
          last={last}
        />
      )
    );
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Controles" sub={!hay ? datos.tiendas[tienda] : quedan ? `${quedan === 1 ? 'Queda 1' : `Quedan ${quedan}`} por anotar hoy` : 'Lo de hoy está anotado'} />
      <Body>
        {usuario.oficina && tiendas.length > 1 && <Desplegable label="Tienda" value={tienda} onChange={onTienda} options={tiendas.map(([value, label]) => ({ value, label }))} />}
        {!hay && !suyos.length && (
          <Vacio>
            {onPreparar
              ? 'Esta tienda todavía no tiene controles. Cópialos de tu plan APPCC: temperaturas, limpieza, plagas y lo que lleves en papel.'
              : 'La oficina todavía no ha puesto los controles de esta tienda.'}
          </Vacio>
        )}
        {mirar.length > 0 && (
          <div>
            <SectionTitle>Fuera de límite, por mirar</SectionTitle>
            {mirar.map((r, i) => filaRegistro(r, i === mirar.length - 1))}
          </div>
        )}
        {deHoy.length > 0 && (
          <div>
            <SectionTitle>Hoy</SectionTitle>
            {[...deHoy].sort((a, b) => Number(!faltan(a)) - Number(!faltan(b))).map((t, i) => filaTurno(t, i === deHoy.length - 1))}
          </div>
        )}
        {largas.length > 0 && (
          <div>
            <SectionTitle>Esta semana y este mes</SectionTitle>
            {largas.map((t, i) => filaTurno(t, i === largas.length - 1))}
          </div>
        )}
        {huecos.length > 0 && (
          <div>
            <SectionTitle>Sin anotar</SectionTitle>
            {huecos.map(([dia, hs], i) => {
              const nombres = hs.map((h) => `${h.control.nombre}${h.hechas.length ? ` (${h.hechas.length} de ${h.deben})` : ''}`);
              return (
                <ListRow
                  key={dia}
                  title={mayuscula(diaSemanaTexto(dia))}
                  sub={nombres.length > 4 ? `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más` : nombres.join(', ')}
                  right={onCerrada && hs.some((h) => h.control.cada === 'dia') && <LinkButton onClick={() => onCerrada(dia)}>Estaba cerrada</LinkButton>}
                  last={i === huecos.length - 1}
                />
              );
            })}
            <Vacio>No se puede rellenar después: en la descarga sale como «sin anotar».</Vacio>
          </div>
        )}
        {ultimos.length > 0 && (
          <div>
            <SectionTitle right={suyos.length > ultimos.length && <LinkButton onClick={() => setTodos(true)}>Ver más</LinkButton>}>Lo último anotado</SectionTitle>
            {ultimos.map((r, i) => filaRegistro(r, i === ultimos.length - 1))}
          </div>
        )}
      </Body>
      {(onDescargar || onPreparar) && (
        <Footer>
          {onPreparar && (
            <Button onClick={onPreparar} variant={hay ? 'secondary' : 'primary'} style={{ flex: '1 1 0' }}>
              {hay ? 'Cambiar' : 'Preparar los controles'}
            </Button>
          )}
          {onDescargar && hay && (
            <Button onClick={onDescargar} variant="secondary" style={{ flex: '1 1 0' }}>
              Descargar
            </Button>
          )}
        </Footer>
      )}
    </div>
  );
}

/** What is checked when something arrives, next to the delivery it is about. */
export function ControlesEntrega({ entrega, onAnotar, onRegistro }: { entrega: Pick<Entrega, 'id' | 'tienda_id'>; /** Missing once it is closed. */ onAnotar?: (control: string) => void; onRegistro: (id: string) => void }) {
  const { datos } = useFuente();
  const hechos = valen(datos.registros.filter((r) => r.entrega_id === entrega.id)).sort((a, b) => a.ocurrido_at.localeCompare(b.ocurrido_at));
  const faltan = onAnotar ? controlesDe(datos, entrega.tienda_id).filter((c) => c.cada === 'entrega' && !hechos.some((r) => controlDe(datos, r)?.serie === c.serie)) : [];
  const n = hechos.length + faltan.length;
  if (!n) return null;
  return (
    <div>
      <SectionTitle>Controles de esta entrega</SectionTitle>
      {hechos.map((r, i) => {
        const c = controlDe(datos, r);
        return c && <ListRow key={r.id} onClick={() => onRegistro(r.id)} title={c.nombre} sub={mayuscula(limiteTexto(c) || 'hecho o no')} right={<Estado tono={r.bien ? 'apagado' : 'alerta'} meta={hora(r.ocurrido_at)}>{valorTexto(c, r)}</Estado>} last={i === n - 1} />;
      })}
      {faltan.map((c, i) => (
        <ListRow key={c.id} onClick={() => onAnotar!(c.id)} title={c.nombre} sub={mayuscula(limiteTexto(c) || 'hecho o no')} right={<Estado tono="activo">Anotar</Estado>} last={hechos.length + i === n - 1} />
      ))}
    </div>
  );
}
