# Logia · Recepción y reclamaciones

Vite + React 18 + TypeScript. The UI started as an implementation of a Claude Design
prototype: when changing a screen, match the existing inline-style idiom rather than
introducing a styling layer.

- Design-system components come from `public/ds/` via the `UI` proxy in `src/ds.ts`.
  The bundle's stylesheet is a closed set of utility classes; for any colour outside it
  use the CSS tokens directly (`var(--primary)`, `var(--destructive)`, …).
- The brand is Alba. Its colours and headline letter live in `public/marca/marca.css`, shared by the app,
  the landing and the suppliers' page; the logo is `src/components/Marca.tsx`. No yellow next to the green.
  `logia` and `ailelog` stay in the Android id, storage keys and badge codes: changing them breaks installs.
- There is one set of screens (`src/Dock.tsx`, `src/screens/`) and two sources of data behind
  the `Fuente` interface (`src/datos/fuente.ts`): `src/real/` and `src/demo/`. A screen never
  asks which one it has, except to simulate a microphone or a camera in the demo.
- Sample data stays in `src/demo/`, loaded apart. The real app never imports it and never fills
  in what it could not read.
- What the agent asks for on a delivery is optional and limited (`elegirPeticiones`): it always
  gives its reason, and everything else can be accepted with one tap.
- `GEMINI_API_KEY` and the service role key live in Supabase secrets. Never prefix them with
  `VITE_` and never read them from client code.
- Offline-first: write to the phone (`src/real/almacen.ts`) before the network, and keep every
  server write safe to repeat.
- Amounts, deadlines and permissions belong in SQL or `reglas.ts`, never in a prompt.
- Never edit a migration that has been deployed; add another one.
- Vercel serves the landing and the page where suppliers answer a claim (`landing/responder/`,
  `api/respuesta.ts`), never the app. Whoever opens that page has no account: it shows one claim and
  nothing else of the chain, and what they answer is a proposal the office accepts or not.

Run `npm run typecheck`, `npm run build` and `npm run test:rules` before pushing, and
`npm run test:local` when touching `supabase/` or `src/real/`.
