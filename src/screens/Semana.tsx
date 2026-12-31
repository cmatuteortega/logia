import { useState } from 'react';
import { euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconReclamacion } from '../components/icons';
import { Aviso, Body, Cifras, Dato, ListRow, Marca, RADIUS, SectionTitle, Segmented, Vacio } from '../components/ui';
import type { Datos, FilaPanel } from '../datos/tipos';

type Cifra = Exclude<keyof FilaPanel, 'periodo' | 'tienda_id'>;
const CIFRAS: Cifra[] = ['entregas', 'incidencias', 'por_cobrar', 'cobrado', 'tirado', 'donado', 'salvado', 'roto', 'sin_precio'];

/** Only whole euros in the large figures: cents do not help to decide. */
export const euro = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export const sumar = (filas: FilaPanel[]) => Object.fromEntries(CIFRAS.map((c) => [c, filas.reduce((t, f) => t + Number(f[c]), 0)])) as Record<Cifra, number>;

export type Periodo = FilaPanel['periodo'];

/** What the chain comes to, store by store. There is nothing by employee, on purpose: the figures are
 *  for deciding what to change in a store, not for comparing people. */
export default function Semana({ datos, inicial = 'semana', onBack, onReclamaciones }: { datos: Datos; inicial?: Periodo; onBack: () => void; onReclamaciones: () => void }) {
  const [periodo, setPeriodo] = useState<Periodo>(inicial);
  const filas = datos.panel.filter((f) => f.periodo === periodo).sort((a, b) => Number(b.tirado) - Number(a.tirado));
  const t = sumar(filas);
  const detalle = (s: Record<Cifra, number>) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
      <Dato label="Tirado por caducidad">{euros(s.tirado)}</Dato>
      <Dato label="Salvado al rebajar">{euros(s.salvado)}</Dato>
      <Dato label="Donado">{euros(s.donado)}</Dato>
      <Dato label="Roto en tienda">{euros(s.roto)}</Dato>
      <Dato label="Entregas">{s.entregas}</Dato>
      <Dato label="Con reclamación">{s.incidencias}</Dato>
    </div>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Resumen" sub="A precio de coste, sin IVA" />
      <Body>
        <Segmented
          label="Periodo"
          value={periodo}
          onChange={setPeriodo}
          options={[
            { value: 'anterior', label: 'Semana pasada' },
            { value: 'semana', label: 'Esta semana' },
            { value: 'mes', label: 'Este mes' },
          ]}
        />
        {!filas.length && <Vacio>Todavía no hay números. Hace falta conexión la primera vez.</Vacio>}
        {filas.length > 0 && (
          <>
            <Cifras items={[{ label: 'Cobrado', value: euro(t.cobrado) }, { label: 'Por cobrar ahora', value: euro(t.por_cobrar) }]} />
            <ListRow lead={<Marca><IconReclamacion /></Marca>} title="Ver las reclamaciones" onClick={onReclamaciones} last />
            {detalle(t)}
            {t.sin_precio > 0 && (
              <Aviso titulo={t.sin_precio === 1 ? 'Falta una anotación por sumar' : `Faltan ${t.sin_precio} anotaciones por sumar`}>
                Ese producto nunca ha venido con precio en un albarán.
              </Aviso>
            )}
            {filas.length > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SectionTitle>Tienda a tienda</SectionTitle>
                {filas.map((f) => (
                  <div key={f.tienda_id} style={{ padding: 14, borderRadius: RADIUS, border: '1px solid var(--border)', background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ font: '400 17px/1.2 var(--font-heading)', color: 'var(--foreground)' }}>{datos.tiendas[f.tienda_id] ?? 'Tienda'}</div>
                    {detalle(sumar([f]))}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Body>
    </div>
  );
}
