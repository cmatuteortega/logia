import { useState } from 'react';
import Header from '../components/Header';
import { Aviso, Body, Button, Footer, LinkButton, ListRow, SectionTitle, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';

/** What is still only on this phone, and what the server did not accept. */
export default function Cola({ onBack }: { onBack: () => void }) {
  const { cola, reintentar, olvidar } = useFuente();
  const [enviando, setEnviando] = useState(false);
  const [seguro, setSeguro] = useState<string | null>(null);
  const n = cola.pendientes + cola.errores;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Cola de sincronización" />
      <Body>
        {!n && <Vacio>Todo está enviado.</Vacio>}
        {cola.pendientes > 0 && (
          <Aviso titulo={cola.pendientes === 1 ? '1 envío pendiente' : `${cola.pendientes} envíos pendientes`}>
            {cola.online ? 'Se están enviando.' : 'Se envían solos al recuperar la cobertura.'} No desinstales la app hasta entonces.
          </Aviso>
        )}
        {cola.rechazados.length > 0 && (
          <div>
            <SectionTitle>El servidor no lo ha aceptado</SectionTitle>
            {cola.rechazados.map((r, i) => (
              <ListRow
                key={r.id}
                title={r.titulo}
                sub={r.motivo}
                right={
                  r.olvidable && (
                    <LinkButton onClick={() => (seguro === r.id ? void olvidar(r.id) : setSeguro(r.id))}>{seguro === r.id ? '¿Seguro?' : 'Descartar'}</LinkButton>
                  )
                }
                last={i === cola.rechazados.length - 1}
              />
            ))}
          </div>
        )}
      </Body>
      {n > 0 && (
        <Footer>
          <Button
            disabled={enviando}
            onClick={() => {
              setEnviando(true);
              void reintentar().finally(() => setEnviando(false));
            }}
            style={{ flex: 1 }}
          >
            {enviando ? 'Enviando…' : 'Enviar ahora'}
          </Button>
        </Footer>
      )}
    </div>
  );
}
