import { useState } from 'react';
import { MOTIVOS } from '../../supabase/functions/_shared/reglas';
import UI from '../ds';
import Camera from './Camera';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconConductor, IconEtiqueta } from '../components/icons';
import { Aviso, Body, BotonVoz, Button, Campo, Desplegable, Footer, Foto, ListRow, PedirFoto, SectionTitle, Segmented } from '../components/ui';
import { ErrorLectura, useFuente } from '../datos/fuente';
import { cajasN, estadoRotura, IMPUTA, type Diferencia } from '../datos/logica';
import type { Entrega, FotoRef, OrigenAlba, OrigenRotura } from '../datos/tipos';

/** A breakage being filled in. */
export type Borrador = {
  origen: OrigenRotura;
  producto_id: string | null;
  ean: string;
  nombre: string;
  /** Nobody has said yet which product it is. */
  porNombrar: boolean;
  /** About the whole note when no line is chosen. */
  entrega: Entrega | null;
  linea_id: string | null;
  sub: string;
  motivo: string;
  cajas: number | null;
  observaciones: string;
  fotos: FotoRef[];
  /** Set when it settles a difference: those boxes never entered the count. */
  diferencia?: Diferencia;
  /** Set when Alba offered it. */
  alba?: OrigenAlba;
};

type Props = {
  b: Borrador;
  onCambiar: (c: Partial<Borrador>) => void;
  onProducto?: () => void;
  onBack: () => void;
  onSave: () => void;
};

const ORIGEN_LABEL: Record<OrigenRotura, string> = {
  balda: 'Producto en balda',
  conductor: 'Albarán del conductor',
  descarga: 'Durante la descarga',
};

export default function RoturaForm({ b, onCambiar, onProducto, onBack, onSave }: Props) {
  const fuente = useFuente();
  const [camara, setCamara] = useState(false);
  const [oyendo, setOyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const { ajustes } = fuente.datos;
  const sola = !!b.cajas && estadoRotura(b.cajas, ajustes) === 'aprobada';
  const dePie = !!b.producto_id && b.origen !== 'descarga' && !b.entrega;

  const conVoz = async (audio: Blob | null) => {
    setOyendo(true);
    setAviso(null);
    try {
      const r = await fuente.leerRotura(audio ?? new Blob());
      // What the person already chose is not overwritten by what was heard.
      onCambiar({
        ...(b.porNombrar && r.producto ? { nombre: r.producto } : {}),
        ...(r.cajas ? { cajas: r.cajas } : {}),
        ...(MOTIVOS.includes(r.motivo) ? { motivo: r.motivo } : {}),
        observaciones: r.observaciones || b.observaciones,
      });
    } catch (e) {
      setAviso(e instanceof ErrorLectura && e.fallo === 'sin_conexion' ? 'Sin conexión no puedo escucharte. Escríbelo.' : 'No te he entendido. Repítelo o escríbelo.');
    }
    setOyendo(false);
  };

  const elegir = (id: string) => {
    const l = b.entrega!.lineas.find((x) => x.id === id);
    onCambiar(l ? { linea_id: l.id, producto_id: l.producto_id, ean: l.ean, nombre: l.nombre } : { linea_id: null, producto_id: null, ean: '', nombre: '' });
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header
        onBack={onBack}
        title="Registrar rotura"
        sub={dePie ? undefined : ORIGEN_LABEL[b.origen]}
        right={
          fuente.demo ? (
            <Button onClick={() => void conVoz(null)} disabled={oyendo} variant="secondary" style={{ height: 44, padding: '0 14px', fontSize: 14, marginRight: 12 }}>
              {oyendo ? 'Escuchando…' : 'Contarlo'}
            </Button>
          ) : (
            <BotonVoz ocupado={oyendo} onAudio={(a) => void conVoz(a)} onFallo={() => setAviso('No hay acceso al micrófono.')} style={{ marginRight: 12 }}>
              Contarlo
            </BotonVoz>
          )
        }
      />

      <Body>
        {aviso && <Aviso titulo={aviso} />}
        <ListRow
          lead={<Foto foto={b.fotos[0]} alt="Evidencia" size={56} />}
          title={b.nombre || (b.entrega ? [b.entrega.numero, b.entrega.proveedor].filter(Boolean).join(' · ') : 'Producto sin identificar')}
          sub={
            <>
              {b.sub && (
                <>
                  {b.sub}
                  <br />
                </>
              )}
              Imputa: {IMPUTA[b.origen]}
            </>
          }
          onClick={onProducto}
          last
        />

        {b.porNombrar && <Campo label="Producto" value={b.nombre} onChange={(nombre) => onCambiar({ nombre })} />}
        {b.entrega && !b.diferencia && b.entrega.lineas.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Qué producto?</SectionTitle>
            <Desplegable
              label="Producto"
              value={b.linea_id ?? (b.origen === 'conductor' ? '' : null)}
              onChange={elegir}
              options={[
                ...(b.origen === 'conductor' ? [{ value: '', label: 'Todo el albarán' }] : []),
                ...b.entrega.lineas.map((l) => ({ value: l.id, label: l.nombre })),
              ]}
            />
          </div>
        )}

        {dePie && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Dónde se ha roto?</SectionTitle>
            <Segmented
              label="Dónde se ha roto"
              value={b.origen}
              onChange={(origen) => onCambiar({ origen })}
              options={[
                { value: 'balda', label: 'En balda', icon: <IconEtiqueta size={20} /> },
                { value: 'conductor', label: 'En la entrega', icon: <IconConductor size={20} /> },
              ]}
            />
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Motivo</SectionTitle>
          <Desplegable label="Motivo" value={b.motivo} onChange={(motivo) => onCambiar({ motivo })} options={MOTIVOS.map((m) => ({ value: m, label: m }))} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Cantidad afectada</SectionTitle>
          <StepperRow label="Cajas roturadas" hint="0,5 si es media caja" value={b.cajas} onChange={(cajas) => onCambiar({ cajas })} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Evidencia</SectionTitle>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {b.fotos.map((f) => (
              <Foto key={f.id} foto={f} alt="Foto de la rotura" size={78} />
            ))}
            <PedirFoto onClick={() => setCamara(true)} label="Fotografiar la rotura" />
          </div>
          <UI.Textarea
            aria-label="Observaciones"
            placeholder="Observaciones (opcional)…"
            value={b.observaciones}
            onChange={(e: { target: { value: string } }) => onCambiar({ observaciones: e.target.value })}
            style={{ height: 78, minHeight: 78, resize: 'none', fontSize: 14 }}
          />
        </div>

        <UI.Alert style={{ fontSize: 13, padding: '12px 14px' }}>
          <UI.AlertTitle>{sola ? 'Se aprueba sola' : 'Necesita aprobación'}</UI.AlertTitle>
          <UI.AlertDescription>
            {sola ? `Hasta ${cajasN(ajustes.rotura_sola)} no hace falta que la mire nadie.` : 'La aprueba el responsable; sin cobertura, se envía al recuperarla.'}
          </UI.AlertDescription>
        </UI.Alert>
      </Body>

      <Footer>
        <Button onClick={onBack} variant="secondary">
          Cancelar
        </Button>
        <Button
          onClick={onSave}
          variant="danger"
          disabled={!b.cajas || oyendo || (!b.nombre.trim() && !(b.entrega && b.origen === 'conductor'))}
          style={{ flex: 1 }}
        >
          Registrar rotura
        </Button>
      </Footer>
      {camara && (
        <Camera
          mode="incidencia"
          title="Rotura"
          subtitle={b.nombre || 'Evidencia'}
          onBack={() => setCamara(false)}
          onShoot={(foto) => {
            setCamara(false);
            if (foto) void fuente.guardarFoto(foto, 'rotura').then((f) => onCambiar({ fotos: [...b.fotos, f] }));
          }}
        />
      )}
    </div>
  );
}
