import { useState } from 'react';
import UI from '../ds';
import Header from '../components/Header';
import { StepperRow } from '../components/Stepper';
import { IconCheck, IconChevronDown, IconConductor, IconEtiqueta, IconFoto } from '../components/icons';
import { Body, Button, Footer, Foto, ListRow, RADIUS, SectionTitle, Segmented } from '../components/ui';
import { MOTIVOS } from '../data/fixtures';

export type RoturaOrigenTipo = 'balda' | 'conductor' | 'descarga';

type Props = {
  origen: RoturaOrigenTipo;
  /** Present when the breakage starts from a product: the employee then says where it happened. */
  onOrigen?: (o: RoturaOrigenTipo) => void;
  producto: string;
  productoSub: string;
  onProducto?: () => void;
  photo: string | null;
  motivo: string;
  onMotivo: (m: string) => void;
  cajas: number;
  onCajas: (d: number) => void;
  observaciones: string;
  onObservaciones: (v: string) => void;
  onBack: () => void;
  onSave: () => void;
};

export const IMPUTA: Record<RoturaOrigenTipo, string> = {
  conductor: 'transportista',
  balda: 'almacén',
  descarga: 'proveedor',
};

const ORIGEN_LABEL: Record<RoturaOrigenTipo, string> = {
  balda: 'Producto en balda',
  conductor: 'Albarán del conductor',
  descarga: 'Durante la descarga',
};

export default function RoturaForm(p: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={p.onBack} title="Registrar rotura" sub={p.onOrigen ? undefined : ORIGEN_LABEL[p.origen]} />

      <Body>
        <ListRow
          lead={<Foto src={p.photo} alt="Evidencia" size={56} />}
          title={p.producto}
          sub={
            <>
              {p.productoSub}
              <br />
              Imputa: {IMPUTA[p.origen]}
            </>
          }
          onClick={p.onProducto}
          last
        />

        {p.onOrigen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Dónde se ha roto?</SectionTitle>
            <Segmented
              label="Dónde se ha roto"
              value={p.origen}
              onChange={p.onOrigen}
              options={[
                { value: 'balda', label: 'En balda', icon: <IconEtiqueta size={20} /> },
                { value: 'conductor', label: 'En la entrega', icon: <IconConductor size={20} /> },
              ]}
            />
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Motivo</SectionTitle>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              style={{
                width: '100%',
                height: 56,
                padding: '0 16px',
                borderRadius: RADIUS,
                border: '1px solid var(--border)',
                background: 'var(--card)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                cursor: 'pointer',
                font: '600 15px var(--font-sans)',
                color: 'var(--foreground)',
              }}
            >
              {p.motivo}
              <div style={{ color: 'var(--muted-foreground)', flexShrink: 0, display: 'flex' }}>
                <IconChevronDown size={20} />
              </div>
            </button>
            {open && (
              <div
                style={{
                  position: 'absolute',
                  top: 60,
                  left: 0,
                  right: 0,
                  zIndex: 20,
                  borderRadius: RADIUS,
                  border: '1px solid var(--border)',
                  background: 'var(--popover)',
                  boxShadow: '0 18px 40px oklch(0 0 0 / .18)',
                  overflow: 'hidden',
                }}
              >
                {MOTIVOS.map((m) => {
                  const sel = m === p.motivo;
                  return (
                    <button
                      type="button"
                      key={m}
                      onClick={() => {
                        p.onMotivo(m);
                        setOpen(false);
                      }}
                      className="press-ghost"
                      style={{
                        width: '100%',
                        height: 52,
                        border: 0,
                        padding: '0 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        cursor: 'pointer',
                        font: `${sel ? 600 : 500} 15px var(--font-sans)`,
                        color: 'var(--popover-foreground)',
                        background: sel ? 'var(--accent)' : 'transparent',
                      }}
                    >
                      {m}
                      {sel && <IconCheck size={20} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Cantidad afectada</SectionTitle>
          <StepperRow
            label="Cajas roturadas"
            hint="salen del stock recibido"
            value={p.cajas}
            onDec={() => p.onCajas(-1)}
            onInc={() => p.onCajas(1)}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SectionTitle>Evidencia</SectionTitle>
          <div style={{ display: 'flex', gap: 10 }}>
            {p.photo ? (
              <Foto src={p.photo} alt="Foto de la rotura" size={78} />
            ) : (
              <div
                style={{
                  width: 78,
                  height: 78,
                  boxSizing: 'border-box',
                  flexShrink: 0,
                  borderRadius: RADIUS,
                  border: '1px dashed var(--muted-foreground)',
                  color: 'var(--muted-foreground)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  font: '400 12px/1 var(--font-sans)',
                }}
              >
                <IconFoto size={22} />
                Sin foto
              </div>
            )}
            <div style={{ flex: 1, display: 'flex', alignSelf: 'stretch' }}>
              <UI.Textarea
                placeholder="Observaciones (opcional)…"
                value={p.observaciones}
                onChange={(e) => p.onObservaciones(e.target.value)}
                style={{ height: 78, minHeight: 78, resize: 'none', flex: 1, fontSize: 14 }}
              />
            </div>
          </div>
        </div>

        <UI.Alert style={{ fontSize: 13, padding: '12px 14px' }}>
          <UI.AlertTitle>Necesita aprobación</UI.AlertTitle>
          <UI.AlertDescription>
            La rotura se envía al responsable de almacén; queda en la cola hasta que haya cobertura.
          </UI.AlertDescription>
        </UI.Alert>
      </Body>

      <Footer>
        <Button onClick={p.onBack} variant="secondary">
          Cancelar
        </Button>
        <Button onClick={p.onSave} variant="danger" disabled={p.cajas === 0} style={{ flex: 1 }}>
          Registrar rotura
        </Button>
      </Footer>
    </div>
  );
}
