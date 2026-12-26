# ailelog · Recepción de albaranes

Android-first warehouse app for receiving delivery notes (albaranes): photograph the
note, let Gemini extract every product line, then scan each product label and confirm
the real quantity so discrepancies surface on the spot. Also covers breakage
(roturas) and a review queue for quantities and short expiry dates.

Implementation of the Claude Design handoff (`Recepcion Albaranes.dc.html`).
React 18 + Vite + TypeScript, rendered against the shipped WorkspaceUI design system.

> **Note:** this repository previously held the Logia landing page (Next.js +
> Supabase). That project is preserved on the `cambios` branch.

## Running locally

```bash
npm install
cp .env.example .env.local   # add your Gemini key
npm run dev
```

Open http://localhost:5173. The app fills the window; from 900px wide the menu stays on
the left and the current screen opens next to it.

The camera needs a secure context — `localhost` works, but testing on a phone over
LAN needs HTTPS. Without camera permission the viewfinder falls back to a placeholder
and scans use fixture data.

## Login

The app opens on a QR scanner for the employee badge. Username and password is the
alternative, and builds with `VITE_DEV_LOGIN=true` (the CI debug APK) or `npm run dev`
also show an "Acceso dev" button that skips both. Leave the variable unset for a release.

A badge is a QR whose text is `ailelog:emp:<tarjeta>`. To make one:
`npx qrcode -o badge.png "ailelog:emp:JM-4821"`.

There is no employee backend yet: `src/services/auth.ts` checks the demo employees in
`src/data/fixtures.ts`, which ship inside the APK. That identifies who is working, it is
not access control. Replace those lookups with a real endpoint before production.

## Deploying

| Output | Built by | Source |
|---|---|---|
| Android app (APK) | GitHub Actions | `src/`, `android/` |
| Product landing page | Vercel | `landing/` |
| `/api/gemini` (used by the APK), `/api/leads` (landing form) | Vercel functions | `api/` |

The app itself is no longer published on the web; `npm run dev` still runs it in a
browser for development. The landing runs with `npm run dev:landing`.

Set these in the Vercel project's environment variables. They are server-side only:

- `GEMINI_API_KEY`: without it, every AI call in the app falls back to fixture data.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: where demo requests are saved. Create
  the table with `supabase/leads.sql`. Without them the form shows an error.

## Android APK

`.github/workflows/android.yml` wraps the web build with Capacitor and uploads a debug
APK as the `ailelog-apk` artifact of each run. The app calls the deployed function at
`VITE_API_BASE`, so the Gemini key never ships inside the APK.

Debug builds are signed with a throwaway key per run: uninstall the previous one before
installing a newer APK.

The manual `Android smoke test` workflow installs the APK on an emulator and runs a real
scan and chat against the deployed function.

## Layout

| Path | What |
|---|---|
| `src/screens/` | one file per screen of the design |
| `src/components/` | shell, shared UI pieces (`ui.tsx`), AI input bar, steppers, overlays, icons (Lucide) |
| `src/services/` | Gemini calls and the write seams |
| `src/data/fixtures.ts` | offline fallback data |
| `src/data/demo.ts` | demo products, receptions and breakages, and how to read them |
| `src/hooks/useDemo.ts` | in-memory demo store: what a real one has to replace |
| `src/hooks/useRutas.ts` | trail of screens, so "back" returns to where you came from |
| `server/gemini.ts` | request forwarder shared by dev proxy and deployed function |
| `api/gemini.ts` | Vercel serverless function |
| `public/ds/` | design-system bundle, copied verbatim from the handoff |

`public/ds/` reads `window.React` / `window.ReactDOM` when it evaluates, so `src/ds.ts`
installs the app's own React instances before injecting the script tag and only then
mounts. Components are reached through the `UI` proxy (`UI.Badge`, `UI.Item`, …).

## Gemini

One endpoint, `POST /api/gemini`, with the model named in the body. The Vite dev server
and the Vercel function both delegate to `server/gemini.ts`, so local and deployed
behaviour cannot drift.

| Function | Input | Output |
|---|---|---|
| `scanAlbaran` | delivery-note photo | number, supplier, date, carrier, pallets, all product lines |
| `scanEtiqueta` | label photo | EAN, lot, expiry |
| `scanEan` | photo of any product | EAN, name |
| `askAssistant` | question + dock state | assistant reply |

Each falls back to `src/data/fixtures.ts` when the key is absent or the call fails, so
the app stays navigable offline — which matters, since the whole design assumes patchy
warehouse coverage and a sync queue.

`saveLinea`, `saveRotura` and `closeAlbaran` are write seams: they enqueue locally and
are the single place to plug in a real backend.

## Product and reception sheets (demo)

The scan-search button beside the chat bar leads to a product (by EAN or name) or a
reception (by delivery note or supplier). The two sheets link to each other and both lead
to *Revisar* and *Roturar*. With nothing pending, *Revisar* on a product asks for a manual
recount that overwrites the quantity the app had.

Everything changed there lives in `useDemo` and is **lost when the app closes**. Still
missing for real use: storage, and a barcode reader that works without coverage (today the
EAN is read from a photo by Gemini, and the sample product opens when that is unavailable).

## Deviations from the prototype

- **The mic never auto-sends.** In the prototype, releasing the mic fired the message on
  the same tap. Here dictation fills the box and swaps the button to the send arrow;
  sending is a separate tap, matching what was asked for in the design chat.
- **The left-hand spec column is not implemented** — it was reviewer commentary on the
  prototype canvas, not part of the product.
- **The analyzing overlay is real work, not a fixed 1.5s timer.** It stays up for at
  least 900ms so it never flashes.
