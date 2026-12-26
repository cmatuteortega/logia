# Logia · Recepción y reclamaciones

Android-first app for small supermarket chains. The store photographs the delivery note,
counts a few lines blind and closes the delivery. An agent turns what was missing or damaged
into a claim, the office approves it, and it stays open until the credit note shows up.

React 18 + Vite + TypeScript, wrapped with Capacitor. Everything behind the app runs on
Supabase. Vercel only hosts the marketing landing.

## How it fits together

| Piece | Where |
|---|---|
| Real app: store and office | `src/real/` |
| Demo: the original prototype, always with sample data | `src/App.tsx`, `src/screens/`, `src/data/` |
| Tables, permissions, amounts and history | `supabase/migrations/` |
| Reading notes, labels and voice | `supabase/functions/leer` |
| The agent: drafts claims, picks the day's tasks | `supabase/functions/agente` |
| Rules shared by app and server | `supabase/functions/_shared/reglas.ts` |
| Landing and its form | `landing/`, `api/leads.ts` (Vercel) |

- **Nothing is lost offline.** Photos, counts and notes are written to IndexedDB first and
  uploaded later (`src/real/sync.ts`). Every upload can be repeated without duplicating.
- **Nothing is invented.** If a note cannot be read the app says so and keeps the photo.
- **The database decides.** Tables are read-only for the app; writes go through functions
  that check who is asking. A closed delivery cannot be edited, and `hechos` only grows.
- **The agent proposes.** It never sends, never confirms quantities and never writes a figure:
  amounts come from the database and the text around them is discarded if it contains any.
- **Phase gates:** `select * from metricas_tienda` gives deliveries, median minutes and
  corrections per 100 lines, by store and week.

Not built yet: sending and chasing claims without a person, reading invoices to find the
credit note, and the money panel (phase 3 of the plan).

## Running locally

```bash
npm install
npx supabase start           # needs Docker
cp .env.example .env.local   # URL and anon key printed by the previous command
npm run dev
```

Without those two values the app only offers the demo. The camera and the microphone need
`localhost` or HTTPS.

## Tests

```bash
npm run test:rules     # rules, no services needed
npm run test:local     # permissions + whole path in a browser, on the local stack
```

`test:local` replaces Gemini with fixed answers, so it says nothing about reading quality.
That needs a set of real delivery notes corrected by hand.

## Deploying the backend

```bash
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase secrets set GEMINI_API_KEY=… AGENTE_SECRETO=…
npx supabase functions deploy
```

Then, once per project:

1. Create the two Vault secrets described in `supabase/migrations/*_ronda_agente.sql`, so the
   agent runs every ten minutes.
2. Turn off public sign-ups in Authentication. Accounts are created with
   `scripts/alta-cliente.mjs`, which adds a chain, its stores and its people.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository variables in GitHub
   Actions. Both are public values; the service role key must never leave the server.

## Android APK

`.github/workflows/android.yml` builds a debug APK and uploads it as `ailelog-apk`. Debug
builds are signed with a throwaway key per run: uninstall the previous one first, and check
that nothing is waiting to be uploaded before you do.

## Landing

`npm run dev:landing`. Its form saves to a `leads` table (`landing/leads.sql`) through
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, set in Vercel.

## Demo: deviations from the prototype

- **The mic never auto-sends.** In the prototype, releasing the mic fired the message on
  the same tap. Here dictation fills the box and swaps the button to the send arrow;
  sending is a separate tap, matching what was asked for in the design chat.
- **The left-hand spec column is not implemented** — it was reviewer commentary on the
  prototype canvas, not part of the product.
- **The demo never calls the AI**, so its analyzing overlay is only a short pause.
