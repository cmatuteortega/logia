import { useState } from 'react';
import Header from '../components/Header';
import { Aviso, Body, Button, Footer, LinkButton, ListRow, SectionTitle, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { cosasN, sinEnviar } from '../datos/logica';

/** What is still only on this phone, and what the server did not accept. */
export default function Cola({ onBack }: { onBack: () => void }) {
  const { cola, reintentar, olvidar } = useFuente();
  const [enviando, setEnviando] = useState(false);
  const [seguro, setSeguro] = useState<string | null>(null);
  const n = sinEnviar(cola);
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Sin enviar" />
      <Body>
        {!n && <Vacio>Todo está enviado.</Vacio>}
        {cola.pendientes > 0 && (
          <Aviso titulo={`${cosasN(cola.pendientes)} por enviar`}>
            {!cola.online
              ? 'Se envía solo al recuperar la cobertura.'
              : cola.atascada
                ? 'Hay conexión, pero el servidor lleva un rato sin responder. Se sigue intentando solo.'
                : 'Se está enviando.'}{' '}
            No desinstales la app hasta que se envíe.
          </Aviso>
        )}
        {cola.bloqueados > 0 && (
          <Aviso titulo={`${cosasN(cola.bloqueados)} en espera`}>
            {cola.bloqueados === 1 ? 'Depende' : 'Dependen'} de una recepción que el servidor no ha aceptado. No se {cola.bloqueados === 1 ? 'envía' : 'envían'} hasta que la acepte.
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
