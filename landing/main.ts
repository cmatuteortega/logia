import './landing.css';

const form = document.querySelector<HTMLFormElement>('#lead')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const button = form.querySelector('button')!;

const say = (kind: 'ok' | 'error' | '', text: string) => {
  status.className = kind;
  status.textContent = text;
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  button.disabled = true;
  say('', 'Enviando…');
  try {
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(typeof body?.error === 'string' ? body.error : '');
    }
    form.reset();
    say('ok', 'Recibido. Te escribiremos para preparar la demo.');
  } catch (err) {
    const known = err instanceof Error && !(err instanceof TypeError) && err.message;
    say('error', known || 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.');
  } finally {
    button.disabled = false;
  }
});
