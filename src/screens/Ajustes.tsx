import { useState, type ReactNode } from 'react';
import { LIMITES, type Ajustes as TAjustes, type Control, type Revisa } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconConductor, IconControles, IconEquipo } from '../components/icons';
import { StepperRow } from '../components/Stepper';
import { Aviso, Body, Button, Footer, ListRow, Marca, Nota, SectionTitle, Segmented } from '../components/ui';
import { useFuente } from '../datos/fuente';

const CONTROL: Record<Control, [string, string]> = {
  poco: ['Poco', 'Una o dos comprobaciones por entrega. Para proveedores de confianza y días de mucho lío.'],
  normal: ['Normal', 'Hasta cuatro por entrega: lo que falló la última vez, algo de lo más caro y las fechas de lo fresco.'],
  mucho: ['Mucho', 'Hasta ocho por entrega, con al menos tres líneas contadas. Tarda más y se escapa menos.'],
};

const REVISA: Record<Revisa, [string, string]> = {
  todos: ['Cualquiera', 'Quien esté en la tienda decide si una diferencia se reclama, se acepta o se corrige.'],
  encargado: ['Encargado', 'Los demás la ven, pero la deciden el encargado de la tienda o la oficina. Pon encargado en cada tienda, en Equipo y tarjetas.'],
};

const Grupo = ({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <SectionTitle>{titulo}</SectionTitle>
    {children}
    {nota && <Nota>{nota}</Nota>}
  </div>
);

type Props = { onBack: () => void; onEquipo: () => void; onProveedores: () => void; onControles: () => void; onHecho: (msg: string) => void };

/** The rules of the chain. The database is the one that applies them. */
export default function Ajustes({ onBack, onEquipo, onProveedores, onControles, onHecho }: Props) {
  const { datos, usuario, cola, guardarAjustes } = useFuente();
  // Only what was touched here, so what somebody else changes meanwhile still shows.
  const [cambios, setCambios] = useState<Partial<TAjustes>>({});
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const a: TAjustes = { ...datos.ajustes, ...cambios };
  const tocado = (Object.keys(cambios) as (keyof TAjustes)[]).some((k) => cambios[k] !== datos.ajustes[k]);

  const paso = (k: keyof typeof LIMITES, label: string, hint: string, de = 1) => {
    const [min, max] = LIMITES[k];
    return (
      <StepperRow
        label={label}
        hint={hint}
        value={a[k]}
        onChange={(n) => setCambios((c) => ({ ...c, [k]: Math.min(max, Math.max(min, a[k] + Math.sign((n ?? min) - a[k]) * de)) }))}
        escribir={false}
      />
    );
  };

  const guardar = async () => {
    setGuardando(true);
    setFallo(false);
    try {
      await guardarAjustes(cambios);
      setCambios({});
      onHecho('Ajustes guardados');
    } catch {
      setFallo(true);
    }
    setGuardando(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Ajustes" sub={`${usuario.cadena} · todas las tiendas`} />
      <Body gap={26}>
        {!cola.online && <Aviso titulo="Sin cobertura">Los ajustes solo se pueden cambiar con conexión.</Aviso>}

        <div>
          <ListRow lead={<Marca><IconEquipo /></Marca>} title="Equipo y tarjetas" sub="Quién entra en la app, y sus tarjetas" onClick={onEquipo} />
          <ListRow lead={<Marca><IconConductor /></Marca>} title="Proveedores" sub="Su correo para reclamar, su NIF y su dirección" onClick={onProveedores} />
          <ListRow lead={<Marca><IconControles /></Marca>} title="Controles de las tiendas" sub="Temperaturas, limpieza y lo demás de tu plan APPCC" onClick={onControles} last />
        </div>

        <Grupo titulo="Qué pide Alba al recibir" nota={CONTROL[a.control][1]}>
          <Segmented
            label="Qué pide Alba al recibir"
            value={a.control}
            onChange={(control) => setCambios((c) => ({ ...c, control }))}
            options={(Object.keys(CONTROL) as Control[]).map((value) => ({ value, label: CONTROL[value][0] }))}
          />
        </Grupo>

        <Grupo titulo="Quién decide las diferencias" nota={REVISA[a.revisa][1]}>
          <Segmented
            label="Quién decide las diferencias"
            value={a.revisa}
            onChange={(revisa) => setCambios((c) => ({ ...c, revisa }))}
            options={(Object.keys(REVISA) as Revisa[]).map((value) => ({ value, label: REVISA[value][0] }))}
          />
        </Grupo>

        <Grupo titulo="Roturas" nota="Las aprobadas así quedan en el historial. Las que ya están esperando siguen esperando.">
          {paso('rotura_sola', 'Aprobar solas', a.rotura_sola ? `hasta ${a.rotura_sola === 1 ? '1 caja' : `${a.rotura_sola} cajas`}` : 'ninguna: las miras todas')}
        </Grupo>

        <Grupo titulo="Caducidades" nota="Cada tienda ve estas preguntas al abrir la app, repartidas entre lo ya caducado y lo que está a punto. El descuento es el que sale puesto; se puede cambiar cada vez.">
          {paso('caducidad_dias', 'Preguntar antes', a.caducidad_dias === 1 ? 'el día de antes' : `${a.caducidad_dias} días antes de caducar`)}
          {paso('caducidad_tareas', 'Productos al día', a.caducidad_tareas ? 'como mucho, por tienda' : 'no se pregunta por ninguno')}
          {paso('descuento', 'Rebajar', `un ${a.descuento} % si no se dice otra cosa`, 5)}
        </Grupo>

        <Grupo titulo="Proveedores y precios" nota="El plazo cuenta para las reclamaciones nuevas. Para lo que llega envasado, el Código de Comercio da cuatro días.">
          {paso('reclamar_dias', 'Plazo para reclamar', a.reclamar_dias === 1 ? 'día desde la entrega' : 'días desde la entrega')}
          {paso('subida_pct', 'Avisar si sube', `más de un ${a.subida_pct} % por caja`)}
        </Grupo>

        {fallo && <Aviso tono="alerta" titulo="No se han podido guardar">Comprueba la conexión y vuelve a intentarlo.</Aviso>}
      </Body>
      <Footer>
        <Button onClick={() => void guardar()} disabled={!tocado || guardando || !cola.online} style={{ flex: 1 }}>
          {guardando ? 'Guardando…' : 'Guardar ajustes'}
        </Button>
      </Footer>
    </div>
  );
}
