# Alba AI · Recepción y reclamaciones

Android-first app for small supermarket chains. The store photographs the delivery note,
accepts the lines and closes the delivery; the agent asks for a count or a photo on a few of
them and says why. Once somebody confirms what was missing or damaged, the office sends the
claim the agent has written, and it stays open until the credit note shows up.

React 18 + Vite + TypeScript, wrapped with Capacitor. Everything behind the app runs on
Supabase. Vercel hosts the marketing landing and the page where suppliers answer a claim.

## How it fits together

| Piece | Where |
|---|---|
| Screens, the same for everyone | `src/Dock.tsx`, `src/screens/`, `src/components/` |
| What the screens need from outside, and what they derive from it | `src/datos/` |
| Real data: phone, upload queue and server | `src/real/` |
| Demo: the same screens over sample data, in memory | `src/demo/` |
| Tables, permissions, amounts and history | `supabase/migrations/` |
| Reading notes, labels and voice | `supabase/functions/leer` |
| Alba: answers with the store's own data and opens the right screen | `supabase/functions/alba` |
| Signing in with an employee badge | `supabase/functions/tarjeta` |
| The office adds and removes store staff | `supabase/functions/equipo` |
| The agent: drafts claims, picks the day's tasks | `supabase/functions/agente` |
| Files to download: PDF, Excel and ZIP | `src/archivos/` |
| Gaps and failures of the checks, for the app, the PDF and Alba | `supabase/functions/_shared/controles.ts` |
| Rules shared by app and server | `supabase/functions/_shared/reglas.ts` |
| Landing and its form | `landing/`, `api/leads.ts` (Vercel) |
| Supplier's answer to a claim | `landing/responder/`, `api/respuesta.ts` (Vercel), `supabase/functions/respuesta` |

- **Nothing is lost offline.** Photos, counts and notes are written to IndexedDB first and
  uploaded later (`src/real/sync.ts`). Every upload can be repeated without duplicating.
- **Nothing is invented.** If a note cannot be read the app says so and keeps the photo.
- **The database decides.** Tables are read-only for the app; writes go through functions
  that check who is asking. A closed delivery cannot be edited, and `hechos` only grows.
- **A person confirms.** A claim cannot be sent while one of its differences is unreviewed.
- **The agent proposes.** It never sends, never confirms quantities and never writes a figure:
  amounts come from the database and the text around them is discarded if it contains any.
- **Alba looks things up and shows the way.** The model picks among fixed queries
  (`supabase/functions/alba/herramientas.ts`), which run with the permissions of whoever asks; it
  never writes SQL. To get something done it offers a button that opens the screen already filled
  in, and nothing is saved until the person confirms it there. An answer with a figure that is not
  in the data is sent back once and, if it is still wrong, not shown.
- **Older apps keep working.** Every request to `alba` says what that app can open (`controles`): buttons
  it does not know are never sent to it. Do the same when adding a type of `Accion` or of sheet.
- **Conversations stay on the phone.** The history with Alba is kept in IndexedDB, per person, and
  is not uploaded. It is deleted after 30 days without use unless pinned. In a long one the model
  gets a summary plus the last turns, and a figure said over an hour ago has to be looked up again
  (`src/datos/charlas.ts`).
- **The office sets its own rules.** Whoever has the `oficina` role gets a gear at the top of the
  first screen: how much the agent asks for, which breakages are approved alone, when expiry is
  asked about, the term to claim, from what rise a price is pointed out, supplier emails and store
  staff with their badges. The rules are columns of `cadenas`, one set per chain, applied by the
  database and kept in limits there; `AJUSTES` and `LIMITES` in `reglas.ts` have to match. Changing
  them needs coverage and goes into `hechos`; phones pick them up with their next refresh.
- **A date is followed to the end.** Every date of a delivery, and the ones read on a shelf, stays in
  view (`lotes_vivos`, `lotesDe`) until somebody says that none are left or what was done with them.
  What has been marked down is asked about again the next day, and what left the shelf in between
  counts as saved. An expired lot nobody ever mentioned is dropped after a week.
- **Three roles.** `tienda`, `encargado` (runs one store: approves breakages others recorded there and,
  if the chain says so, is the only one there who settles differences) and `oficina`. The first screen
  is the same: what has to be done now for the store, what has to be decided and four figures for the office.
- **Figures by store, never by person.** `panel()` gives what is owed, recovered, thrown away and
  saved, at cost, to the office only. There is no ranking of employees on purpose.
- **The history is asked for, not kept.** A phone keeps the last 35 days (`GUARDA_DIAS`). *Histórico y
  datos*, only for the office, searches everything ever received by supplier, note number, product,
  barcode or lot (`historico()`) and adds up any period (`datos_historico()`), with the same sums as
  `panel()`: both read `movimientos()`. Claims count with the delivery they are about. An old sheet and
  its photo are fetched one at a time (`verEntrega`) and can only be looked at.
- **Reminders come from the phone.** With the app closed, the phone itself says what expires that day
  (`src/real/recordatorios.ts`), from what it knew the last time it was open. It cannot say what others
  have done since: that needs a push service, see `PENDIENTE.md`.
- **Checks of the food safety plan.** The office copies them from its own plan, store by store:
  temperatures with their limits, cleaning and other tasks done or not, by day, week, month or delivery.
  `PLANTILLAS` in `reglas.ts` are only a start, with the limits of RD 1021/2022. Alba does not write the
  plan, and the AI never saves a record nor decides if it is fine: the limit does, in `guardar_registro`.
  It can read a thermometer from its photo, which fills in the box and stays with the record; somebody
  compares it and saves. Alba offers the check already open with the figure the person has said.
- **A record cannot be tidied up.** What was not written down is worked out (`huecosDe`) and shown, never
  filled in later; a correction goes next to the original and has to say why; a record keeps when it
  happened and when it reached the server; and a failure waits for somebody else in charge to look at it.
  Changing a check creates another version (`serie`), so old records keep the limit of their day. The app,
  the PDF and Alba work out the gaps with the same function.
- **Goods of animal origin need their lot.** When the note does not bring it, the agent asks for a photo of
  the label on some lines and the delivery points out the rest (`faltaLote`). It never stops a delivery.
- **Files are made on the phone.** `descarga()` gives the data of one of three packages (inspection,
  accountant, waste) and `src/archivos/` turns it into a file that goes out through Android's share sheet
  or as a browser download. No copy of it is left on a server, and who asked for it goes into `hechos`.
  Whoever runs a store can only get the inspection of theirs, which carries no amounts. `DESCARGA_DIAS`
  has to match `descarga_dias()`.
- **No stock. Sales are not known, so a product shows the last quantity anyone saw.
- **Phase gates:** `select * from metricas_tienda` gives deliveries, median minutes and
  corrections per 100 lines, by store and week.

Not built yet: sending and chasing claims without a person, reading invoices to find the
credit note, temperature sensors, records of their own for a butcher's or a bakery, staff training, and a desktop back office. Settings stay in the app until there is one.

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
npx supabase db push --remote
npx supabase secrets set GEMINI_API_KEY=… AGENTE_SECRETO=…
npx supabase functions deploy --remote
```

Without `--remote`, `db push` goes to the local stack. Push the database before handing out a new
app: it reads columns an older one does not have, and without them nothing refreshes. Deploy the
functions right after `db push`: Alba's queries use database functions. Phones with the previous app
keep working.
`GEMINI_MODEL_ALBA` is an optional secret to give Alba a stronger model than the one that reads
notes and labels (`GEMINI_MODEL`).

Then, once per project:

1. Create the two Vault secrets described in `supabase/migrations/*_ronda_agente.sql`, so the
   agent runs every ten minutes.
2. Turn off public sign-ups in Authentication. Accounts are created with
   `scripts/alta-cliente.mjs`, which adds a chain, its stores and its people, and writes
   `tarjetas.html` with the QR badges to print. A badge opens a session by itself: treat it
   as a password. Only store staff get one. From then on the office adds store staff, replaces
   lost badges and removes people from *Ajustes* → *Equipo y tarjetas*; office accounts are still
   created by hand.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository variables in GitHub
   Actions. Both are public values; the service role key must never leave the server.

## Android APK

`.github/workflows/android.yml` builds the APK and uploads it as `alba-apk`. It is signed
with the app's own key, so each version installs over the previous one, when these repository
secrets exist:

- `ANDROID_KEYSTORE`: the PKCS12 keystore in base64 (alias `logia`).
- `ANDROID_KEYSTORE_PASSWORD`.

This repository is public: the keystore never goes in it. Keep a copy somewhere safe, because
without it installed phones can no longer be updated. Without the secrets the workflow falls
back to a debug build signed with a throwaway key, which only installs after uninstalling the
previous one (that deletes whatever is waiting to be uploaded).

To sign locally: `LOGIA_KEYSTORE=/path/logia.p12 LOGIA_KEYSTORE_PASSWORD=… ./gradlew assembleRelease`.
The version code comes from the commit's date, so a phone refuses an older build.

## Landing

It sells Alba as two things at once: the records a store has to keep and what to do next with them.
Every law it cites names its article, and it says what Alba does not do (no food safety plan, no
waste plan, no automatic recorder). Keep both when changing the copy, and promise only what the app does.

`npm run dev:landing`. In production at https://albaai.vercel.app, set as `alias` in `vercel.json`; keep the
older address there, because suppliers' links already sent use it. Its form saves to the `leads` table through `SUPABASE_URL`
and `SUPABASE_ANON_KEY`, set in Vercel. That key can add requests and not read them; never give
Vercel the service role key.

Each request is also emailed when `RESEND_API_KEY` and `LEADS_EMAIL` are set in Vercel. It is sent
from `onboarding@resend.dev`, which only delivers to the address of the Resend account; any other
recipient needs a verified domain. If the email fails, the request is still in the table.

## Supplier's answer

The email of a claim carries a link to `/responder` on the same site. The supplier sees the lines and
the photos, accepts all, part or none of each line, and says how they will credit it, without an
account. The office then accepts that amount, which closes the discussion and keeps what was asked for
at first, or insists. Nothing the supplier sends moves a claim by itself.

- The link is 32 random bytes after the `#`, so it never reaches the server's logs, and the database
  only keeps its digest. It lasts 30 days, and *Anular los enlaces enviados* closes the ones sent.
- `api/respuesta.ts` passes the request to the `respuesta` function with the same `SUPABASE_URL` and
  `SUPABASE_ANON_KEY` as the landing. Nothing new to set in Vercel.
- The app writes links to `VITE_WEB_URL`, or to the site in production when it is not set. Set it as
  a repository variable in GitHub Actions if the domain changes.

## Demo

"Ver la demostración" on the first screen, or the only option in a build without a server. It
keeps the rules of the real app, never calls the server or the AI, and starts over when closed.

The mic never sends by itself, in the demo or in the app: it fills the box, and sending is a
separate tap.
