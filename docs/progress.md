# Progress

What has been done, newest first. Each working session adds an entry, so the next one can pick
up without re-reading the whole history.

## 2026-12-30 (branch `fix/login-keeps-password`, from `main` at `9197de4`)

- **Signing out leaves the sign-in form empty (D31 amended).** David found the user and password still
  typed after "Cerrar sesión". Reproduced on the old code, then checked on a production build:
  signing out, signing in again without reloading, an expired session, and a click before the page has
  loaded.
- **Production and staging to be separated**, asked by the developer: David wants to try things, and
  `staging.agrosoil.marketia.store` opened administration's real system, because nginx answers names
  it doesn't know with its first site. The switch prepared on 15 December goes ahead: production takes
  `agrosoil.marketia.store` with the data of that moment, and staging its own name.
  `deploy/README.md` brought up to date; both environments now follow `main` (D14 amended).
- **Next:** merge into `main` and push; staging's certificate (P3); the switch, after hours (S1–S7).
  Until then nobody tries anything on either address.
- **After the switch:** the support guide given to David names the `staging` folder as the real one.

## 2026-12-28 (branch `feature/legal-collection`, with `fix/statement-exchange-rate` merged in)

Legal collection redone (D74) after administration's four images and eight audios of the 24th
(`audios-24-dic/`, outside the repo).

- **Interest by the day**, like administration's spreadsheet: 30-day months, simple, on capital only,
  from the day after each due date. Its three sample accounts come out to the cent (in the tests, as
  figures without names). It becomes a charge with a payment, when fixed up to a day, or with an
  agreement, and is never worked out again.
- **Rate and exchange rate per case**: 6.96 for debts due by 30 June 2026.
- **Registration in one step**, with debts that aren't in the system typed by campaign and capital.
- **Payments applied to "Cobranza legal"**, apart from the customer's other debt.
- **Role "Abogado"** and permissions `legal.view`, `legal.register`, `legal.manage`.
- **Technicians** lose a debt the day it goes to legal and no longer see it; the reports show it under
  "Cobranza legal". **Report 17**: capital recovered and interest paid, apart.
- **Found on screen and fixed:** a payment and the interest charged along with it share their time, and
  random ids decided which came first, so some payments went to capital before interest. The ledger is
  now read debits first. Also, long filters and notes ran off the sheet in every report's PDF.
- Migration `0047_legal_collection` regenerated; it was never released.
- Checked on screen (PC and phone) and in the PDFs as administrator, lawyer and technician, on a copy
  of the manual's fictional data.
- **Tell administration:** its example of 5 December gives US$ 176 by the day, not 180.
- Merged into `main` (`bf6efa4`) and running on the server since the same day, after a backup. The
  migration was rehearsed on the backup of the 17th. The scope document has a version 1.2.
- **Next:** the lawyer's user, once administration gives the name; then its first one or two legal
  accounts, reviewed together before it types the rest.

## 2026-12-28 (branch `fix/statement-exchange-rate`, from `main` at `4f4670a`)

- **The statement's PDF shows the exchange rate (D73):** a "T/C" column, as on screen, and the debt
  in bolivianos on both, each note at its own rate. Asked by administration on 24 December.
- Checked on screen and in the PDF with the manual's fictional data.
- **Next:** merge into `main`, push and update the server (no migration). Then legal collection,
  with administration's answers of 24 December (`audios-24-dic/`, outside the repo).

## 2026-12-22 (branch `fix/december-feedback-3`, from `main` at `fb4aba6`)

What administration raised on 21 and 22 December while counting its warehouses.

- **"Corregir vencimiento" (D71):** Inventario → Stock corrects a lot's expiry, with a reason, in
  every warehouse at once. The change log shows both dates and the reason.
- **Partial counts say what they do:** what is entered replaces the stock of the chosen products
  instead of adding to it, and a lot left out ends at zero.
- **"También vende" (D72):** a user who isn't a technician can be chosen as one in customers, notes,
  withdrawals and reports (`users.sells`, migration 0046). Travel allowances stay with technicians.
- Checked on screen against the manual's fictional data. The 244 unit and 257 integration tests
  passed, the integration ones on a throwaway Postgres in memory.
- **Known gap:** a count or a purchase that gives another expiry for a lot that has one still keeps
  the first without saying so.
- **Waiting on administration:** correct the two products mixed up in the opening count with a
  partial count, before typing the notes since the 17th.
- **Legal collection's branch:** its migration becomes 0047 when `main` is merged into it.
- **Next:** merge into `main`, push and update the server (backup first: one migration).

## 2026-12-18 (branch `fix/december-feedback-2`, from `main` at `f10d0a2`)

`fix/december-feedback` merged into `main`, pushed and running on staging. What administration and
David raised that day, built as fixes; legal collection still comes after.

- **"Corregir" on any confirmed delivery (D69):** administration fixes each line's quantity and
  price, and the campaign, with a reason. The debt is reversed and posted again on the note's date,
  and a note that took stock gives back and takes again only what changed, which the kardex marks
  "(corrección)". Customer, date and products still mean voiding the note.
- **The back of an invoice (D68 amended):** a travel expense and a vehicle cost take a second,
  optional photo. Built our way; administration hasn't said how it wants it.
- **Product lines (D70):** Productos → Líneas, where administration adds, renames and deactivates
  them, with a mark for the ones report 1 leaves out of "Sin agroquímicos" (`product_lines`,
  migration 0045). Rehearsed on staging's copy of the 17th: every product row and the sales of each
  line came out the same.
- Each was checked on screen against the manual's fictional data. With the machine short of memory,
  the integration tests for D70 timed out emptying the tables between tests; all 252 passed on a
  throwaway Postgres with its data in memory (`--tmpfs`, through `TEST_DATABASE_URL`).
- **Waiting on administration, not on us:** the remark on product descriptions, and the opening count
  of Almacén Central whose reason reads "PRUEBA".
- **Email (D66):** nothing is sent yet. Production needs a mail account of Agrosoil's (a Gmail with
  an app password is enough) in its `.env`, and real addresses in the users' profiles.
- **Legal collection's branch:** its `0042_legal_collection` becomes 0046 when `main` is merged into
  it.
- **Next:** merge into `main`, push and update staging (backup first: one migration); the certificate
  for `staging.agrosoil.marketia.store`, whose DNS record exists; then the switch to production.

## 2026-12-17, evening (branch `fix/december-feedback`, from `main` at `a66a5e6`)

Administration's and David's remarks of the 17th, built as fixes; legal collection comes after.

- **Codes as administration knows them:** customer codes show with three digits (`042`), and
  customers and products are listed by code in notes, conversions, the portfolio, the catalog and
  every inventory screen and report.
- **Travel report like the spreadsheet (D68 amended):** the page and the PDF go by category in the
  spreadsheet's order, each with its own columns and total (odometer for fuel, day of the week for
  food, vehicle and both payers for vehicle costs); the PDF is portrait. An expense administration
  added or changed says "Corregido por" with name and time (`corrected_by`, `corrected_at`,
  migration 0042); the technician's own change drops it.
- **Withdrawals (D55 amended):** none dated before the warehouse's opening count (Santa Rosa's was
  dated the 10th against an opening of the 16th).
- **Partial counts (D53 amended):** administration picks the products when opening a count; only
  those are entered and compared, and the rest of the warehouse stays as it is. A warehouse's first
  count is always complete (`stock_count_products`, migration 0043).
- **Vehicle costs outside the reports (D68 amended):** Viáticos → Gastos de vehículos, where
  administration records what Agrosoil pays directly, with the invoice's photo, beside the vehicle
  costs of reports already sent; report 15 adds them to the Agrosoil column (`vehicle_costs`,
  migration 0044).
- Checked on screen against the manual's fictional data: the report page and PDF, the partial count
  (form, page, list), the vehicle costs (form, list, report 15).
- `pnpm check` passed for each commit; on this slow machine a few unrelated files timed out once
  and passed when run again.
- **Waiting:** two photos per expense (front and back of the invoice), until administration sends
  the photo; the remark on product descriptions.
- **Legal collection's branch:** main now has migrations 0042–0044, so its `0042_legal_collection`
  becomes 0045 when `main` is merged into it.
- **Next:** merge into `main`, push and update staging (backup first: three migrations); then pin
  production; then legal collection.

## 2026-12-17 (branch `fix/administration-feedback`, from `main`)

- **Administration's audios of 16 December** (count of Santa Rosa, first real travel reports):
  - **Counts (D53 amended):** a warehouse's first count shows "Stock inicial" and says it will be
    the opening stock from the moment it is opened, not only once approved; the repository works it
    out (`isOpening`) while no count of the warehouse is approved. The system's column is "Antes del
    conteo", and the review line no longer says the keeper finished, since administration may count.
  - **Travel allowances (D68 amended):** "Código de control" is "N° de factura o recibo" on the form,
    the report and the PDF (same column). A report isn't sent while the week's first or last fuel
    load lacks the odometer (`fuelLoadsMissingOdometer`); the form says so under the field.
  - Tests: the opening flag before approval and after a cancellation, the odometer rule (domain and
    the whole flow); a report-14 test now gives its fuel load an odometer.
- **Data in staging:** the zones Chiquitos and Cuatro Cañadas, created by us at the start, renamed
  Norte and Este in the app (administration asked for those two on 7 November).
- **New request, outside the scope:** vehicle costs Agrosoil pays outside any report, entered by
  administration or the keeper. Waits for David's decision.
- **Production rehearsal on the server** (P2, P4, P5): production's folder and `.env`, staging's
  backup of 15 December restored, the app healthy on `69fe72e`. Nobody reaches it yet.
- **Clean-up before production opens** (`deploy/cleanup-demo-data.sql`, README step S3b): removes the
  276 notes voided by undone conversions, the developer's and David's test notes, receipts, charges
  and the count cancelled on 11 December, with their ledger entries and reversals, allocations,
  photos, change-log rows and every session. It stops if a real balance or the stock would move; only
  the customer of test notes 1000 and 2000 changes (US$ 850). Receipt 6, a real payment allocated to
  a note an undone conversion voided, keeps its campaign and amount without that note. Rehearsed on
  staging's backup of 15 December: a dry run, the real run, and a second run refused.
- **Switch without staging's name:** if David's DNS record isn't there yet, production goes live and
  staging waits, stopped (README, S4).
- **Afternoon (branch `fix/no-staging-banner`):** `main` pushed and production pinned on `2324a5c`
  (healthy, migrations applied). Santa Rosa's opening count had 80 units of 4-Energy lot 20230901
  from a report of 8 December; 40 had been sold on 10 December with notes older than the opening,
  and administration had recorded and then voided a withdrawal to bring them down.
  `deploy/fix-santa-rosa-opening.sql` set the opening to 40 and removed the voided withdrawal on
  staging (rehearsed on that day's backup; only those rows changed). The banner is gone (D14
  amended): for Agrosoil there is one system, so staging takes each version too.
- **Ideas from the afternoon, not built:** a partial count (administration picks the products; the
  rest of the warehouse isn't touched), to correct one product without recounting the warehouse;
  rejecting a withdrawal dated before the warehouse's opening stock. Administration has another
  remark on product descriptions, to be asked about.
- **Next:** staging on the new version, and the switch.

## 2026-12-15 (branch `feature/production`, from `main`)

- **Production from staging's data (D14 amended):** administration has worked on staging as the real
  system, and will do this week's warehouse count there, so production starts as a copy of staging's
  database, on the same server. Production takes `agrosoil.marketia.store` and staging moves to
  `staging.agrosoil.marketia.store`, with the same data, for trying things.
  - Staging's banner: "Sistema de pruebas: lo que registres aquí no es real." on every page, the sign-in
    included, read from `ENVIRONMENT` at run time after `connection()`, so the one image serves
    both environments. Hidden when printing.
  - `deploy/`: `agrosoy-production.https.conf` (the current name and certificate),
    `agrosoy-staging.https.conf` on the new name, `agrosoy-staging.http.conf` as a challenge-only
    file to get staging's certificate before the day without touching the live site,
    `row-counts.sql` to compare both databases, and `.env.example` values for each.
  - `deploy/README.md`, "Production and staging": preparation (DNS, production's folder and `.env`,
    staging's certificate, production's version, a rehearsal) and the switch day (close staging,
    back it up, restore in production, compare rows, one nginx reload, staging on its new name and
    version, production's backups). Staging gets the banner only that day: before it, administration
    still works on staging and would read that their entries aren't real. Also how to release a version (staging follows `main`,
    production pins the SHA) and how to refresh staging from production.
  - Rehearsed locally on staging's copy (`agrosoy_s5_rehearsal`): restoring its dump into an empty
    Postgres 16 and over an older copy with data (`agrosoy_s4_rehearsal2`) gave no errors and the
    same rows in all 55 tables.
- **Outside the repo this week (14 December):** the website template for Agrosoil on Netlify
  (noindex), and the customer messaging document for another of David's prospects.
- **Merged into `main`** with `feature/travel-admin-edits` and `fix/manual-findings`, and pushed.
- **Next:** David creates the DNS record for `staging.agrosoil`; meanwhile production's folder and
  a rehearsal (P2, P4, P5) and the clean-up of the demo data before production opens. Then a switch
  date with administration, after this week's count.

## 2026-12-14 (branch `feature/travel-admin-edits`, from `main`)

- **Administration corrects travel reports (D68 amended),** as promised in the reply to
  administration's questions of 10 December:
  - `travel.manage` corrects, removes and adds expenses (vehicle ones too), receipt photos, the cash
    advanced and the observations on any report until it is paid, without returning it; the report
    keeps its state. Only the technician still sends or deletes their draft. `editableReport` is the
    rule; `allowed` gains `submit` for sending and deleting.
  - The report page shows administration the expense buttons, the "Agregar gasto" form and the
    header form, with a line saying each change goes to the change log under their name. The vehicle
    list puts the report's technician's vehicle first. The edit page accepts `travel.manage`.
  - Saving the header reads position and zone from the report's technician, not from whoever saves.
  - Tests: administration corrects a submitted and an approved report (expenses, receipt, cash
    advanced), the totals and the month's limit follow, everything is refused once paid, and the
    change log names who did each correction; other technicians are still refused.
- **Outside the repo:** the hosting and maintenance service document for David's brand
  (`propuesta/`, with its generator), after his questions about the server: production goes on the
  same VPS as staging.
- **Next:** a browser pass as administration; with the developer's OK, this branch and
  `fix/manual-findings` into `main`, then forward into `feature/legal-collection`.

## 2026-12-10 (outside the repo, `manual/tutorial-inventario/`)

- **Administration's inventory questions** (10 December), answered from D51, D53 and D54:
  - "Inventario desde" already does what they asked: a note dated before it never moves stock, one
    dated from it takes stock from the warehouse it leaves from.
  - The initial inventory is each warehouse's first approved count. A later count, blind for the
    keeper, shows the system's figure, the counted figure and the difference per lot.
  - Their third point asks for a change to D68: travel reports editable by `travel.manage` (fix or
    add expenses, vehicle ones included). It waits for the developer's decision.
- **Inventory tutorial video** (about 73 s, 16:9 with a light 720p copy), built from the manual video's
  pipeline and the chapter 9 screenshots:
  - three steps: "Inventario desde", the initial count, then comparing and adjusting;
  - administration's own example drawn as a timeline (31/12/2026 doesn't move stock, 01/01/2027 is
    the start, 02/01/2027 takes stock);
  - boxes and taps now wait for the word that names them (Whisper's word times), labels over the
    differences columns, and shots of the same screen pan instead of cutting.
  - `takes.py` accepts Whisper's digits ("1", "9") and "al" for "el"; lines 1 and 2 were taken again
    because their first takes ended mid-"s".
- **Solumatic in the app** (e8985bc on `main`, merged forward here): David sells the system under
  his brand, so Correos and the unexpected-error message name Solumatic instead of the developer.
  Repo docs keep SolutionTech. Not pushed yet.

## 2026-12-06 (outside the repo, `manual/video/`)

- **Manual video** built from the manual's own screenshots instead of a live recording, so it could
  ship the same day. `manual/video/film/` holds an HTML film drawn as a function of time:
  `plan.py` places the 18 narration lines and maps each line to screenshots, close-ups and the
  manual's numbered marks; `film.js` animates them (camera tours the marked fields, taps, a
  headline per chapter, subtitles); `render-final.mjs` renders it at 60 fps.
  - One film, two layouts: 16:9 for computers (`?f=16x9`, the developer expects them to watch it
    there) and 9:16 for phones. Light 720p copies of both for WhatsApp and email.
  - Voice: Sulafat (Gemini TTS), one line per request, each checked with Whisper. Music: Mixkit
    "Motivating Mornings", ducked under the voice, mix at -14 LUFS (`mix.sh`).
  - Found in the first draft: lines 7 and 12 sounded clipped ("almace…", "envia…"). Whisper's word
    ends come up to 100 ms early and the voice runs straight on, so `recut.py` now cuts each line at
    the first real silence of 100 ms or more (measured on the audio), and `takes.py` uses the same
    rule for new takes.
- **Scope document "Cambios en el alcance 1 – Cobranza legal", version 1.1** (outside the repo, in
  `propuesta/`; 1.0 kept in `propuesta/anteriores/`):
  - It now describes the agreement's interest as built (D74): the interest to date plus the rate
    charged ahead up to the month of the last capital installment (administration's example:
    US$ 1.280). Version 1.0 still froze the interest owed on the agreement's day.
  - The status names match the app's.
  - The price stays at Bs 2.000, for David to set his own.
- **David's audios (6 December)** (analysis in `audios-6-dic/`):
  - a virtual meeting this week, then the in-person closing (training and acceptance act);
  - production on his VPS with an Agrosoil subdomain he creates;
  - a possible new request for an accounting module, which the proposal leaves out of scope.
- **Next:** the developer reviews the final video; then the manual and the video go to Agrosoil.
  `fix/manual-findings` still waits for approval to merge into `main`.

## 2026-12-05 (branch `feature/legal-collection`, from `feature/week-5`)

- **Scope change 1, legal collection (D74),** asked by administration on 4 December and quoted at
  Bs 2,000:
  - New `legal-collection` module (migration 0042): cases and their campaigns, past interest,
    payment agreements and installments. Permission `legal.manage` ("Cobranza legal", administration
    and management); menu Cobranzas → Cobranza legal and a button in Cobros.
  - Agreement windows read by the existing calculations: payment split (`splitDebt` with
    `capitalFirstOn`), late interest proposals (covered months skipped), oldest-debt allocation
    (`allocateInOrder`), discounts, statements and the technicians' portfolios (`capitalFirst`).
    Legal fees allowed on a closed campaign of an open case.
  - Screens: list by status, open a case (customer → campaigns owed), the case page (what it owes,
    past interest month by month with another figure and its reason, the agreement with an
    installment builder, cancel, close, memorial photo), the plan of payments PDF.
  - The case on the statement (screen and PDF), installments overdue or due this week on Inicio and
    in the daily email, report 16.
  - Tests: unit tests for the agreement window, capital-first splits, technician shares, ordered
    allocation, the case's domain (status, terms, installments, past interest, adjustments, monthly
    installments), and an integration test of the whole flow. The full check passed with the
    database (508 tests).
  - Not checked in the browser yet.
  - **Interest of the agreement** (administration's second audio, 5 December): the agreement now
    charges the rate ahead from its month to the month of its last capital installment, on the
    capital the schedule has pending when each month begins (`agreementInterestMonths`); another
    figure needs a reason and is spread over the months in proportion. Each month is stored
    (`agreement_interest_months`), with the month it runs through on the agreement, so late interest
    runs again after it, and a cancellation gives back the months that hadn't passed with an
    interest discount. The form shows the interest to date, the interest of the agreement month by
    month and the total; the case page, the plan of payments, the statement and report 16 show both.
  - Fixed on the way: the agreement took the interest owed the day before it, so past interest
    charged the same day was left out of it. It now takes everything charged up to today, without
    the payments from its day on.
- **Week 5 merged into `main`** (7bb96b9) and pushed with `feature/week-5`; CI passed and published
  the image. Deploying it to the server is still the developer's step.
- **Also this session:** the scope document "Cambios en el alcance 1 – Cobranza legal (Agrosoil)"
  (outside the repo, in `propuesta/`), without the company's name or a signature section, and on
  `feature/week-5` the fix naming the travel area in Permisos (5f6f759).
- **Administration manual** (outside the repo, in `manual/`): a PDF with screenshots from a copy of
  `main` with fictional data. Chapter 7 (Cobros) was approved as the sample, and the whole manual
  (13 chapters and an annex, 106 pages) is built and waiting for review. `manual/tools/cap-all.sh`
  rebuilds the data and every screenshot in one run. Found on the way, all on `main`:
  - Typing a date in a `DateFilter` (reports, notes list) never applies it: only the calendar
    does. The hidden field is set by hand, then the re-render puts its `defaultValue` back before
    the delayed apply reads it.
  - The return and transfer forms show "Se descuenta US$ 0,00": `follow-up-form.tsx` parses the
    four-decimal unit price with `Money.parse`, which fails and falls back to zero. The saved
    entries are right.
  - The confirmation for charging late interest says "con fecha de hoy", but each charge is dated
    on the last day of its month (D38). Only the text is wrong.
- **Fixed on `fix/manual-findings`** (`dc678fe`, from `main`, not pushed or merged): the three bugs
  above, plus Spanish audit-log labels for `customers.assign_technician`, `link_name` and
  `unlink_name`. `typedLineTotal` is the shared quantity × price for forms. Checked in the browser
  against the manual's copy. It reaches this branch by merging forward once the developer approves it.
- **Manual video:** the scope and script were approved (vertical 9:16, about 2:30, female voice).
  The script is in `manual/video/guion.txt`. The video starts once the manual is approved.
- **Next:** a browser pass of the whole legal-collection flow; the developer reviews the manual with
  the new screenshots. The scope document still describes the earlier interest
  rule and Bs 2,000; it changes once the developer confirms both.

## 2026-12-03 (branch `feature/week-5`)

- **Step 5, files and photos (D67):**
  - New `files` module with `stored_files` (migration 0040): one photo per document and kind, kept
    in the database. The browser reduces each photo to a JPEG of at most 1,600 px and under 1 MB;
    the server checks it is a JPEG under 2 MB.
  - A confirmed note shows "Copia firmada" and a receipt "Comprobante", with "Subir foto",
    "Cambiar foto" and "Quitar" for whoever writes notes or handles payments. A voided one keeps its
    photo. Each photo is served by its document's address (`/notes/{id}/signed-copy`,
    `/payments/{id}/proof`) to whoever may see the document, 404 to anyone else. The change log
    records each upload and removal.
  - Tests: both photos against the database (replace, remove, drafts and voided documents, who may
    upload and see them), the photo check and the image response (headers, 304).
  - Not checked in the browser yet, so the reduction on a real phone photo is still to see.
- **Step 6, travel allowances (D68):**
  - New `travel-allowances` module (migration 0041): vehicles, each technician's monthly limit,
    weekly expense reports and their expenses. Menu "Viáticos" with Informes, Vehículos and Límites
    mensuales; permissions `travel.report` (technicians) and `travel.manage`.
  - The technician starts the week's report, adds each expense (category, amount, control code,
    odometer for fuel, vehicle and who paid for maintenance and accessories) and photographs its
    receipt on the expense, then sends it. Management approves or returns it with a reason;
    administration marks it paid. The page shows the totals per category, what is reimbursed or
    returned, and the month against the limit.
  - The weekly PDF to sign, report 14 (per technician and category, by week or month, with the
    limit by month) and report 15, the monthly cost per vehicle.
  - Tests: the week's totals and limit across two months, the states with who may move them,
    receipts, vehicles and limits, reports 14 and 15; the technicians' default permissions in two
    older tests now include `travel.report`.
  - Not checked in the browser yet.
- **Step 7, closing the week:**
  - Migrations 0039–0041 rehearsed on `agrosoy_s5_rehearsal`, a clone of `agrosoy_s4_rehearsal2`
    (staging's copy with week 4): the 7 new tables are there; notes, lines, ledger, customers,
    payments, stock movements, change log and users are unchanged; a second run applies nothing.
    They only create tables.
  - Browser pass on that copy (dev server with email off), as administration and the test technician
    (logins in the scratchpad): reports 1–15 and their 30 exports; Correos without an account; the
    signed note's and a receipt's photo (a 3000×4000 photo arrives as 1200×1600, about 140 KB); a
    travel report from draft to paid (expenses in two months, a repair paid by Agrosoil, a receipt
    photo, the field errors, the limit, the PDF); reports 14 and 15, also as the technician. Reports
    7, 8 and 12 have no data in the copy; their tests cover them.
  - Fixed what it found:
    - Report 15 showed "[object Object]" as the vehicle and a raw date as the month; test added.
    - Inicio's "Deuda total" and report 6's debt netted balances in customers' favor, so the overdue
      amount came out larger than the debt (D64 amended; report 6 gets "A favor"); test added.
    - A date with its time read "3/12/26, 2:39 p. m." and doubled a sentence's period; it reads
      "03/12/2026, 14:39" everywhere now.
    - An expense's photo button says "Quitar foto", beside the expense's own "Quitar"; the pay step
      says who gives the balance to whom ("El técnico devuelve Bs 369,50").
    - The change log names the travel area "Viáticos"; the report filters' two dates shared a React
      key.
  - Not tried: a real email (no SMTP account yet) and a photo from a real phone.
- **Next:** with the developer's OK, `feature/week-5` into `main`, the push and the deploy (migrations
  0039–0041 on staging); the week 5 demo guide.

## 2026-12-02 (branch `feature/week-5`, from `main`)

- **Week 5 mapped** (roadmap, "Week 5 in detail"): the 14 reports with Excel and PDF exports, the
  daily email, files with the signed note's and the payment proof's photos, travel allowances, and
  what moves to 7–8 December if the week runs short. Checked against the proposal, the scope change
  v1.1 and both meetings' summaries; the payment proof's photo (M6) and the keeper's report of what
  each technician holds (7 November) were added.
- Found while mapping: D31 already resets forms when their screen is hidden (`resetOnLeave`), but
  week 4's inventory forms and the hotfix's forms never got it, and it mounts them again with the
  data they had, which is why "Editar borrador" showed the previous save. D61's `FreshForm` fixes
  the second part; step 0 of week 5 adds `resetOnLeave` to the forms that missed it and rewords D61.
- **Step 0, D31 on every form:** `resetOnLeave` now wraps the 14 forms that missed it: suppliers,
  purchases, warehouse transfers and their receipt, withdrawals, counts (opening, entering a lot,
  administration's decision), stock minimums, "Inventario desde", the voiding forms with a reason,
  an imported note's correction and a sheet's payments. One-click buttons (confirm, remove, finish
  or reopen a count, deactivate) stay as they were, like the earlier modules' status buttons.
  "Inventario desde" is keyed by the saved date. D61 is reworded as completing D31, and no longer
  says back and forward bring back what was typed.
- **Week 4's demo guide** written as a doc, like week 3's: what to set up on staging, the demo's
  13 screens in order, what to decide with administration and what Agrosoil supplies, the two weeks
  left, and the payments.
- **Step 1, the reports frame (D62),** with report 1 as its first report (D63), so the frame is
  checked end to end:
  - "Reportes" next to Inicio; an index of the reports the user may open; a page per report with
    its filters in the URL, and Excel and PDF buttons that carry them. One table per report feeds
    the screen (cards on a phone), the Excel (numbers and dates stored as such) and the PDF
    (letterhead, landscape, column titles repeated on each page).
  - Permissions `reports.view` (own figures; technicians and keepers by default) and `reports.all`
    (everyone's; administration and management). Usuarios → Permisos also gets the Spanish names of
    the inventory, purchases and reports areas, which showed as "inventory" and "purchases".
  - Report 1: net sales, without agrochemicals, cash and credit, collected, % collected and total
    debt per technician and campaign, as each technician's sheet adds them up. The portfolio's
    split by technician (D46) is now `ledgerByTechnician`, shared by both.
  - Tests: report 1 against the database (two technicians, cash and credit, a return and a payment
    split between them; a technician asking for another's figures), and the Excel's typed cells. A
    sample PDF was rendered and looked at.
  - Not checked in the browser yet: the local server was off.
- **Step 2, reports 2–8 (D64),** on the frame of step 1:
  - 2 Cuentas por cobrar (aging and overdue per customer, campaign and technician), 3 Clientes con
    deuda y cancelados, 4 Ingresos (by day, week or month and method, US$ and Bs), 5 Ventas por
    producto (sale unit, liters, kilos, US$), 6 Zonas y técnicos, 7 Devoluciones y traspasos and
    8 Bonificaciones y muestras.
  - The ledger reports (2, 3, 4, 6) split the ledger by technician first and filter after, so a
    filter never moves a payment between technicians; the line reports (5, 7, 8) read confirmed
    notes' lines. New filters: zone, customer, product and period. A column the filter fixed is
    left out. Unit prices get their own column kind, with up to 4 decimals (D60).
  - Tests: every report against the database (aging and overdue before and after the due date, a
    Bs payment kept exact, a technician's part of a payment, a transfer under both campaigns, a
    zone), and the weeks of the period. `next build` passes.
- **Step 3, reports 9–13 (D65),** on week 4's stock queries:
  - 9 Stock por almacén (a table per warehouse, in transit, what each technician holds and since
    when, withdrawals to confirm), 10 Kardex (a warehouse's movements per presentation, with the
    balance before the dates chosen and each movement's document), 11 Productos por vencer
    (expired, 30, 60 and 90 days), 12 Diferencias de inventario (each approved count's shortages and
    surpluses in liters and kilos, without the opening count) and 13 Compras (per supplier, each
    product's average cost by supplier and period, every line).
  - 9 to 12 for whoever sees the stock (`inventory.view`); 13 needs `purchases.manage`. New
    filters: warehouse and supplier. The kardex asks for a warehouse before it shows anything; each
    inventory report says so, or what to try, when it is empty.
  - Fixed on the way: the totals row wrote "Total" under the first column, which in reports 7 and
    8 is the date, so it showed as "undefined/undefined/Total" and broke the cell in Excel. It now
    goes under the first text column.
  - Tests: the five reports against the database (purchases from two suppliers and a voided one, an
    unconfirmed withdrawal, a transfer in transit, an opening count and a later one with
    differences), the average cost and the totals row.
  - Not checked in the browser yet.
- **Step 4, notifications (D66):**
  - Inicio's "Pendientes" now lists the customers with overdue debt for whoever records payments,
    with the amount, linking to the statements with the new filter "Solo con deuda vencida"; the
    "Deuda vencida" figure links there too.
  - The daily email: module `notifications`. From 7:00 Bolivia time, each active user with a real
    address and something waiting gets one email (keepers their warehouses; administration the
    warehouses nobody keeps, late transfers and overdue customers), in text and simple HTML, ten
    items of each kind and a link to the rest. The production server checks every five minutes
    from `instrumentation.ts`, only with `SMTP_HOST` and `SMTP_FROM` set (`nodemailer`).
    Migration 0039: `sent_emails` (each email written down before it goes; a unique index per day
    and person keeps a restart or a second server from sending it twice) and `daily_email_runs`.
  - Administración → Correos: the account's state, "Enviarme una prueba" and the last 50 emails
    with how each went. SMTP variables in both `.env.example` files and an "Email" section in
    `deploy/README.md`.
  - Tests: the emails against the database with a fake mail server (keeper and administration,
    nobody else; overdue customers before and after the due date; nothing before 7:00, without an
    account or twice in a day, also after a restart; a refused email recorded and not retried; the
    test email and its refusals), the overdue filter, the 7:00 boundary and the email's wording.
    `next build` passes, and `next start` with a fake account boots the scheduler without errors.
  - Not checked in the browser yet; no real SMTP account yet (the developer supplies it).
- **Next:** step 5, files and photos; or the browser pass of reports 1–13 and Correos.

## 2026-12-01 (branch `feature/week-4`)

- **The developer's browser pass** on `agrosoy_s4_rehearsal2` (staging's copy with week 4 migrated),
  as administration, a keeper and a technician (local test users, logins in the scratchpad): counts
  sent back and approved, purchases, notes from a warehouse and from what a technician took out,
  withdrawals, a transfer received with differences, minimums, discounts and the hotfix's
  correction. Everything worked as the decisions say; it found two things, fixed:
  - Forms kept what was typed on an earlier visit: "Registrar compra" opened again with the
    purchase just saved, and "Editar borrador" showed an old quantity instead of the saved one.
    Every create and edit page now starts afresh when opened from a link (D61); back and forward
    still restore it. Checked in the browser on a purchase and a draft note.
  - Technicians saw "Nuevo traspaso" and found no warehouse to ship from. The button shows only to
    who can ship from some warehouse, and the page explains it to anyone else (D56 amended).
- A second local server on another port needs `BETTER_AUTH_URL` set to that port, or every sign-in
  is refused as "Invalid origin".
- **Deployed:** `feature/week-4` merged into `main` (`c3c2e66`), CI green and image published;
  on staging migrations 0031–0038 applied (39 in all) and the health check answers from outside
  (`deploy/server-log.md`, 2 December server time).
- Next: the demo guide for week 4, then week 5 (reports, exports, notifications, travel
  allowances).

## 2026-11-27 (branch `feature/week-4`)

- **`main` merged forward** (`98fff5b`), bringing the hotfix (D60). Week 4's migrations were
  renumbered first (`b48c655`): those the entries below call 0030–0037 are now 0031–0038,
  re-stamped on 27 November, after the hotfix's 0030 of 26 November, so a staging that already ran
  the hotfix still applies them. Their snapshots chain after the hotfix's and carry its columns;
  `drizzle-kit generate` finds no changes. Only docs and the migration journal conflicted; the code
  merged on its own (one duplicated import fixed).
- The local `agrosoy_test` was recreated: it had run week 4's migrations under their old stamps.
  `agrosoy_listas_revision` and `agrosoy_s4_rehearsal` did too, so drizzle would run them again
  there; they aren't migrated any further.
- **Rehearsed again** on `agrosoy_s4_rehearsal2`, a clone of `agrosoy_hotfix_rehearsal` (staging's
  copy at 0030): 0031–0038 applied (39 migrations in all), the 15 new tables and the append-only
  trigger on `stock_movements` there; the 75 notes, 117 lines (prices still with 4 decimals, the two
  corrected notes as they were), 130 ledger entries, 19 customers and 187 change-log rows
  unchanged; old notes name no warehouse, so nothing moved stock; a second run applies nothing.
- Next: the developer's own pass in the browser, then `feature/week-4` into `main` and the deploy.

## 2026-11-26 (branch `hotfix/imported-note-correction`, from `main`)

- **Hotfix (D60), from administration's audios of 26 November:** nothing a sheet brought in could be
  changed, and the import rounded Excel's prices to 2 decimals and recomputed the totals.
  - Prices with up to 4 decimals on note lines (`UnitPrice`); the import keeps the sheet's price and
    its own line total; a total more than a cent off is still flagged.
  - "Anular" shows on imported notes too ("N.º 12333 (de planilla)"); a payment it cancels names the
    sheet number.
  - "Corregir" on a confirmed imported delivery: quantities and prices with a reason; the debt is
    reversed and posted again at the note's date; the note shows the correction.
  - "Corregir pagos y devoluciones" per customer on the conciliation; corrected customers marked
    (only reversals written since the sheet was last passed).
  - Migration 0030: `unit_price` numeric(14,4) on note and imported lines; `corrected_at`, `_by`,
    `correction_reason` on notes.
- Checked in the browser on a copy of staging (`agrosoy_hotfix_rehearsal`, from
  `agrosoy_staging_copia` at 0029, migrated to 0030): note 11737 (de planilla) corrected to 10.8833
  per liter (2,176.66, conciliation "Corregido", difference 23.34); Carlos Romero's sheet payment
  176.60 → 180.00 (statement shows it once); note 11735 (de planilla) voided; both corrections named
  in the change log. A local review admin exists only in that copy.
- **Before merging forward into `feature/week-4`:** drizzle applies only migrations newer than the
  last one applied, so week 4's 0030–0037 (stamped 23–25 November) would be skipped on a staging
  that already ran this hotfix (26 November). On the merge, week 4's migrations become 0031–0038,
  re-stamped after the hotfix's, with their snapshots chained after it; the week 4 rehearsal is
  then repeated on a staging copy at 0030.
- **Deployed the same day:** merged into `main` (`ad28599`), CI green, image published; on staging
  migration 0030 applied and the health check answers from outside (`deploy/server-log.md`).
- **Next:** merge `main` forward into `feature/week-4` with its migrations renumbered after 0030.

## 2026-11-23 (branch `feature/week-4`)

- **Demo of 21 November** (week 3 on staging), from its recording: administration found nothing to
  correct in what was shown, and asked:
  - how to enter a negotiated discount, "por si acaso" (half of US$ 300 of interest, for example):
    built, see below;
  - only two zones, **Norte** and **Este**: staging has "Chiquitos" and "Cuatro Cañadas", which are
    localities. Administration's data, no code: rename "Cuatro Cañadas" to "Este" (it keeps its
    customer and prices), rename or deactivate "Chiquitos", and write the places in Localidad;
  - the 4.5 % is answered: always 3 % a month; anything else a contract adds is legal fees (D38);
  - "los gastos y la clasificación" for later, to be explained; and a meeting with the manager,
    who is in town on Mondays until midday.
- **`feature/week-4`** starts from `feature/week-3` for this week's work (inventory and purchasing,
  a week behind schedule; roadmap section of 21 November).
- **Discounts (D49)**: Cobros → Descuentos lists them and "Registrar descuento" enters one: the
  customer, the campaign, on interest or capital, the day, the amount in US$ or as a percent, and
  the reason. The form shows what is owed and what is left while typing. The use case checks the
  limit against what was owed on that day and keeps a percent's origin in the reason. Stored as
  charges that only credit (`interest_discount`, `capital_discount`, no migration). Interest
  discounts count as interest wherever the split is worked out: statements, interest proposals and
  each technician's portfolio. The charges page no longer lists discounts, and the change log reads
  "Registró un descuento a" / "Anuló un descuento de".
- **Week 4 mapped** (roadmap, "Week 4 in detail"): ten steps from warehouses and permissions to the
  deploy, the defaults the week decides, what Agrosoil supplies and what waits for week 5. The
  developer asked to finish the whole week before anything reaches staging.
- **Week 4, step 1 (D50):** Inventario → Almacenes: create, edit, deactivate and reactivate a
  warehouse with its zone and keeper (a keeper or a technician). Five inventory permissions with
  their roles' defaults (`inventory.view`, `inventory.manage`, `inventory.withdraw`,
  `inventory.count`, `purchases.manage`); the change log names the warehouse. Migration 0030.
- **Week 4, step 2 (D51, D7 as built):** lots per presentation ("S/L" when unknown), the append-only
  kardex and its balances per warehouse and per technician, never below zero (`INSUFFICIENT_STOCK`),
  the "Inventario desde" setting, and a warehouse can't be deactivated while it holds stock.
  Migration 0031.
- **Week 4, step 3 (D52):** Inventario → Stock: each warehouse's lots (search by product or code,
  one warehouse, or only lots expired or expiring within 90 days), what each technician holds, and
  the "Inventario desde" card; each product opens its kardex with the running balance. Stock counts
  in the presentation's sale unit. Checked in the browser on `agrosoy_listas_revision` (migrated to
  0031): a warehouse created, its repeated name rejected, the start day saved, test stock listed
  with its expiry badge and kardex, and deactivating a warehouse with stock refused. The minimum
  stock alert waits for step 9.
- **Week 4, step 4 (D53):** Inventario → Conteos: administration opens a count; the warehouse's
  keeper enters lots blind (product, code or S/L, expiry, quantity) and finishes it; administration
  sees system, counted and difference, then approves with a reason, sends it back or cancels it.
  The first approved count of a warehouse is its opening stock. Stock movements gained `seq` so
  movements written together keep their order (migration 0032 with the counts). The menu highlights
  the most specific link (Conteos, not Stock, on /inventory/counts). Checked in the browser on
  `agrosoy_listas_revision`: a count opened, two lots entered (one matched an existing lot written
  in lower case), finished, the differences +10, −5 and −25 (a lot not counted) approved, and the
  stock page showed the result.
- **Week 4, step 5 (D54):** notes take stock. A delivery says "Sale de" (a warehouse, or what its
  technician took out) and each line its lot; confirming checks and takes them (with a message that
  names the product, lot and figures when there isn't enough), voiding gives them back, and a return
  says "Vuelve a" and comes back in its lot or S/L. Notes before "Inventario desde" and imported ones
  move nothing. The form offers the lots there with what is left, picks the first, and suggests the
  warehouse's keeper as who hands over or receives; the note page and PDF show each line's lot.
  Sales reaches inventory through one port, `NoteStock`. Migration 0033. Checked in the browser on
  `agrosoy_listas_revision`: a note from Cuatro Cañadas with lot PRUEBA-1 confirmed (20 → 15, its
  kardex line links to the note), and a return of 2 from it and 3 from an old note without lot went
  back (PRUEBA-1 17, S/L 3). Found and fixed there: the lot select is controlled, so the suggested lot
  sticks; the keeper is suggested when the warehouse comes preselected.
- **Week 4, step 6 (D55, D44 settled):** Inventario → Retiros: "Registrar retiro" and "Devolver al
  almacén" (warehouse, technician, date, product, lot, quantity), stock moved at once, confirmed by
  the warehouse's keeper, voided with a reason. A technician records their own; keepers and
  administration for anyone. The kardex now links counts and withdrawals too. Migration 0034.
  Checked in the browser on `agrosoy_listas_revision`: Favio took 3 of lot N-77 out of Cuatro
  Cañadas (its lot picked by the form), the withdrawal confirmed, the warehouse went 10 → 7 and the
  stock page showed the 3 under "En manos de técnicos".
- **Week 4, step 7 (D56):** Inventario → Traspasos: "Traspaso entre almacenes" shipped by the
  origin's keeper (stock leaves at once, "En tránsito" on the list and the stock page), received by
  the destination's keeper with what arrived of each line and a note; shortfalls stay as differences
  ("Con diferencias"), more than 3 days in transit is flagged, and it is voided only while in transit.
  The kardex links transfers. Migration 0035.
  Checked in the browser on `agrosoy_listas_revision`: San Pedro created, 4 of lot PRUEBA-1 shipped
  from Cuatro Cañadas (17 → 13, "En tránsito"), 3 received with a note, the line showed −1 and the
  transfer "Con diferencias".
- **Week 4, step 8 (D57):** Inventario → Proveedores (create, edit, deactivate) and Compras: a
  purchase into the warehouse it names, with lots, expiries, quantities and US$ prices, the rate in
  force suggested; filtered by supplier, product and dates; voided only while its stock is still
  there. The kardex links purchases. Migration 0036. Checked in the browser on
  `agrosoy_listas_revision`: a supplier added and 12 of a new lot with its expiry bought into San
  Pedro (US$ 114), which its stock showed.
- **Week 4, step 9 (D58):** minimum stock per warehouse and product, set on the warehouse's page and
  shown on Stock under "Bajo el mínimo". The home page's "Pendientes" lists what waits for each
  person: transfers to receive, withdrawals to confirm, counts to fill in or approve, lots expired
  or expiring within 30 days, products below their minimum and late interest. Migration 0037.
  Checked in the browser on `agrosoy_listas_revision`: a minimum of 20 for 4-Energy in San Pedro
  (which holds 15) showed "Bajo el mínimo" on the warehouse, on Stock and in Inicio, next to
  "2 lotes vencen en 30 días o menos".
- **Week 4, step 10 (closing):** glossary updated (minimum stock, Pendientes, purchases into the
  warehouse they name, `count_adjustment`). Migrations 0030–0037 rehearsed on a clone of staging's
  copy (`agrosoy_s4_rehearsal`, from `agrosoy_staging_copia` at 0029): all applied, the 15 new
  tables there, the append-only trigger on `stock_movements`, and the 74 notes, 116 lines and 120
  ledger entries unchanged (notes keep no warehouse, so nothing old moves stock).
- **Step 6 finished:** each technician's page (Stock → their name): what they hold, since when (the
  day each lot's holding last rose from zero) and every withdrawal, note (number and customer) and
  return behind it.
- **Browser pass as a keeper and a technician** on `agrosoy_listas_revision` (their test logins in
  the scratchpad, not the repo). Favio recorded a withdrawal and a note from what he held, which his
  page showed as "Entrega Nº 000008" covering 1 of N-77; Saúl, a technician who keeps Cuatro
  Cañadas, confirmed the withdrawal and received a transfer from "Pendientes". A purchase whose stock
  had partly left was refused a void and kept its stock; another was voided; a supplier was edited,
  deactivated (no longer offered) and reactivated. It found three things, fixed:
  - Saúl couldn't fill in his warehouse's count: `inventory.count` came only with the keeper role.
    It is now every role's default; being the warehouse's keeper is what lets someone count it (D50
    amended).
  - Administration's "Pendientes" repeated each keeper's transfers and withdrawals. It now shows them
    only where a warehouse has no keeper, plus transfers more than 3 days in transit (D58).
  - "1 envases" now reads "1 envase".
- **Week 4, step 10 (D59, asked on 25 November):** notes, receipts and statements, PDF and screen,
  head with the customer's name larger and its NIT, or its CI without one, saying which; the
  receipt's customer signature too. Checked in the browser: note 8 (a CI), receipt 3480 and ADAGRO's
  statement (a NIT). The roadmap's closing became step 11.
- Waiting for the developer's approval to merge `feature/week-4` into `main` and deploy.

## 2026-11-20 (branch `feature/week-3`)

- **Administration's audio of 20 November**, after trying staging: a winter note for the north
  fell in summer because of its date, was voided, and its number couldn't be typed again; the
  customer's statement showed the void as a discount. Built, to ship with week 3:
  - the customer's statement leaves out voided documents and their reversals (D6 amended);
  - a note can take the open campaign right before its date's, in every zone (D37 amended);
  - a voided note's printed number can be typed again; the counter never gives it (D28 amended,
    migration 0029).
- **Not built**: "void and correct" (a voided note copied into a new draft), and the same number
  rule for paper receipts. Both wait for administration to ask.
- **Image under the repository's new owner**: CI and `deploy/compose.yaml` now name
  `ghcr.io/diego785/agrosoy-web`, so pushing to `main` can publish it. The server's `compose.yaml`
  takes the same line when week 3 is deployed.
- **Week 3 to staging**: migrations 0019–0029 rehearsed on a copy of staging's database taken
  before the deploy (`agrosoy_staging_copia`, local); `feature/week-3` merged into `main`, both
  pushed, CI green and the image published. Deployed the same evening (`deploy/server-log.md`,
  2026-11-21): healthy, migrations applied, `/api/health` ok from outside.
- **Next on staging:** check Tito Cruz's statement in the browser, and administration types the
  voided note's number again in winter.
- **After the deploy (D37 amended again):** staging's copy showed why the north's note fell in
  summer: summer started on 1 October when it was typed, and administration then moved summer to
  1 December, which leaves the east's October and November sales without summer. A note now offers
  both open neighbors of its date's campaign, before and after, so the start date no longer has to
  be right; and a campaign is closed and reopened by hand from its page ("Cerrar campaña"), never by
  its dates. Checked in the browser on the local review database (`agrosoy_listas_revision`).
- **Prices copied from the campaign after, too:** staging's winter 2026 had no reference prices
  (only summer had), so transfers and notes in winter suggested none. "Copiar precios de" still
  offers the campaign before, and now the one after too, but only to a sheet without a single price
  while that one has some: in production it should hardly ever show. On winter 2026 it fills the
  empty prices with summer's, sheet by sheet (general and each zone), saved with "Guardar precios".
- **Transfers don't name the campaign they go to** (the transfer date's), and their suggested prices
  come from today's campaign even when the date changes. Proposed a "Pasa a" choice like the note's;
  waiting for the go-ahead.

## 2026-11-16 to 2026-11-19 (branch `feature/week-3`)

- **Built the changes from administration's audios and the customer lists** (roadmap section of
  12–16 November): monthly interest and payments that cover interest first (D38 rewritten, D45);
  debt and collections per technician follow the notes (D46); sheet names linked to existing
  customers (D47); CI apart from NIT, usual payment terms, locality suggestions and changing the
  technician of several customers at once (D48). Migrations 0026–0028.
- **Loader for the cleaned lists**: `corepack pnpm customers:load-lists` (and
  `load-customer-lists.mjs` in the image). Its JSON holds personal data and stays outside the
  repository, with the test guide and the test users' temporary passwords
  (`agrosoy/pruebas-listas/`).
- **Local test database `agrosoy_listas`**: the 153 customers, the 8 technicians, both 2026
  campaigns and the product list. Administration confirmed Favio Añez looks after Ramiro Durán
  this summer.
- **Week 3's last gaps**: a cash note's payment takes a printed receipt number; a return asks who
  receives for Agrosoil and the carrier.
- **Administration's request of 18 November** (D26 amended): the statement's letterhead shows the
  legal name, and Datos de la empresa keeps the bank accounts printed at the statement's foot. The
  real numbers are typed by administration on the settings page, never committed.
- **Left for week 5**: the signed note's photo, with the travel allowances' file storage.
- **Waiting on Agrosoil**: when 4.5 % applies, whether the month of payment is charged, the
  estates' owners.
- Nothing pushed yet.

## 2026-11-12 to 2026-11-16 (branch `feature/week-3`)

- **Staging moved to `agrosoil.marketia.store`** after the old domain expired (commit `ba6fd28`,
  details and undo in `deploy/server-log.md`). Checked from outside on 13 November; signing in
  there is still to try. The certificate renews between 11 January and 10 February 2027.
- **Local presentation:** a production build of `f9e22fe` on a copy of the demo database
  (`agrosoy_inversor`, all migrations); the original demo database is untouched.
- **Administration's audios (12 and 13 November):**
  - interest is **monthly**: December free, then 3 % for every month the debt stays unpaid,
    simple interest. This replaces D38's once-per-due-date rule (to build in week 5);
  - a partial payment covers **interest first**, then capital, and the statement shows the split;
  - a customer's technician changes between campaigns, and a customer may have none (Adagro).
    Already supported, with the portfolio history.
- **The technicians' customer lists arrived** (16 November): eight lists, 153 customers. The
  analysis script and a full dump live outside the repo. Findings:
  - each row's "ZONA" is the system's locality; the footer's "ZONA: ESTE/NORTE" is the zone and
    "ENCARGADO" the technician;
  - the lists hold only customers who still owe: the six customers missing from Favio's sheet are
    paid up (or only got free lines);
  - one customer (same CI) is in two lists: one customer, with each sale kept under its technician;
  - two rows are estates without an owner ("Suelo Rico", "Palmarito II"), asked to administration;
  - only 3 of the 9 debtors in Favio's sales sheet are written as in his list ("Alexander Jimenez"
    vs "ALEXANDER JIMENEZ MONTERO"), so importing the sheets today would duplicate customers;
  - "0" means empty in one list; CI and NIT come apart, some with both; foreign CIs start "E-";
    the same locality is written several ways ("4 Cañadas", "CUATRO CAÑADAS").
- **The portfolio per technician follows the customer's current technician**
  (`drizzle-statement-reader.ts`), so a customer who changes technician takes their old debt along.
  Planned: debt and collections per technician follow the notes.
- **Scope:** everything new is free of charge for Agrosoil and goes into version 1.1 of the scope
  change document (`agrosoy/propuesta/`). The roadmap lists it by week. Decisions get recorded as
  each piece is built (D38 rewritten, D20 amended, new ones for the rest).
- **Still to do before pushing:** a full `corepack pnpm check` with free memory on `f9e22fe` and
  `ba6fd28` (the tests timed out from low memory); the CI and `deploy/compose.yaml` image name for
  the repository's new owner.
- Nothing pushed yet.

## 2026-11-11 (week 3, branch `feature/week-3`)

- **Week 3's remaining items are built**, one commit each, every one with `corepack pnpm check`
  green (320 tests at the end):
  - every payment in bolivianos in the statement (D39) and legal fees as a charge concept (D24);
  - the SIN invoice on confirmed notes, several at once, and in the statement (D40);
  - the spreadsheet import as the main way in: header variants, missing columns, no skipped rows,
    the customer's technician on imported notes (D43);
  - printed receipt numbers and the system's own receipt range (D28);
  - note search, with voided notes out of the list unless asked for;
  - due dates, extensions and overdue debt; the home page shows "Deuda vencida" (D37);
  - the commercial value of free lines (D41) and "Seguir el oficial" (D42);
  - the customer's locality; opening balances per customer and campaign (D29);
  - the company's details from a settings page, printed on every PDF (D26);
  - late-payment interest proposed, charged or waived at `/payments/interest` (D38);
  - returns and transfers that gather lines from several deliveries, started from the customer and
    campaign (D25).
- **Interest fix found while reviewing zones:** a decided interest was remembered by its day, so an
  extension or a moved due date given after charging proposed it again. It is now remembered by the
  due date that set it off (migration 0025).
- **Vencimiento por zona, not built:** the contracts' dates are the same for every zone, and a
  zone-wide due date would follow the customer's current zone backwards. If administration needs to
  give a whole zone more time, the fit is a bulk action that creates each customer's extension.
- **Migrations 0019–0025** are new this week. They ran only on the test database; staging gets them
  when `main` is deployed after approval. 0019 fills the due dates of existing campaigns (checked
  on a copy); 0024 drops `delivery_notes.original_note_id`, whose information stays in each line.
- **Checked in the browser** on a throwaway local database: the interest page (settings, charging,
  waiving, the home notice, the change log). The return and transfer screen was not: `next dev`
  failed locally (Turbopack couldn't create a link under `.next/dev`, access denied), so only its
  integration tests cover it. Look at it before the demo.
- **Before the demo or real data:** set when interest starts at Cobros → Intereses; the campaigns'
  due dates; the note and receipt ranges (D28).
- **Still open:**
  - a payment received with a cash note can't take a printed receipt number yet;
  - returns don't ask yet who receives for Agrosoil or the carrier;
  - the GitHub repository moved to another owner (pushes are redirected), but CI and
    `deploy/compose.yaml` still name `ghcr.io/soluti0n-tech/agrosoy-web`, so publishing the image
    may fail on the next push to `main`.
- Nothing pushed yet.

## 2026-11-10

- **Meeting of 7 November with Agrosoil, recorded in the docs.** Transcribed from the recording;
  the transcript and its summary live outside the repo (`agrosoy/reunion-7-nov/`). New decisions
  D37–D44; D22, D24, D29 and D36 amended; glossary, domain model and roadmap updated. The scope
  changes go to Agrosoil next to the proposal (`agrosoy/propuesta/`) for written approval.
- **What Agrosoil said:**
  - winter contracts are due on 30 November and summer ones on 31 May, sometimes 30 April, with
    extensions for some customers (D37);
  - interest is 3 % for everyone, after a term administration chooses (D38). The developer set it
    once per campaign closing, not monthly;
  - customers want their payments in bolivianos in the statement (D39), and companies the invoice
    number (D40);
  - gifts carry a commercial value (D41), and legal fees are charged to customers in arrears (D24);
  - administration fills and imports its full sheets itself (D43);
  - the zones are Norte and Este;
  - only administration records payments, which was already the default;
  - the keeper must keep control of what other technicians take from the warehouse (D44).
- **Said wrong in the demo, to clear up with Agrosoil:**
  - a printed receipt number goes in its own field (D28), not in "Referencia";
  - a payment in bolivianos can already be recorded in Bs, and then the statement shows it;
  - technicians can't record payments;
  - stock arrives in week 4, and notes from before the cut-off never move it;
  - the official rate isn't followed by itself until D42;
  - the system's note numbers must start above the pads, for example 100001 (D28), not at 1000.
- **Before loading real data on staging:**
  - set the number ranges (D28), the zones and the campaigns' due dates;
  - decide whether to start from an empty database: the 31 notes voided by undoing on 7 November
    still show in the list.
- **Waiting on Agrosoil:**
  - the technicians' customer lists, due Monday 9 November at noon;
  - the manager's answer on who may take product from a warehouse (D44);
  - any missing role.

  Agrosoil's sales sheets don't come to us: administration imports them itself (D43).

## 2026-11-07

- **Change log and permissions speak Spanish everywhere:** passing and undoing a sheet's sales,
  returns and transfers, and the Cobros area showed their codes (`migration.convert_sales`,
  `collections`…); the permission page showed `payments`. Merged into `main` for staging.
- **Staging's sheet, fixed by the developer:** `Ga-3Activ` was registered after the sales were
  passed, so rows 6, 9 and 23 stayed out (US$ 1,232 for Alexander Jimenez, 100 for Kazuo Maeshiro
  Isa, and notes 12110 and 12132 missing). Undoing and passing again is the fix; checked first on
  the test database with the same order (product registered later, undo, pass again: no
  differences).
- **Found, for 9–13 November:** the sales can be passed while products are still pending, and the
  reconciliation works its left-out rows out again from today's catalog, so a product registered
  later empties "Filas que no se pasaron" while the difference stays.
- **Scope mapped against the proposal** (in chat, by module). Proposed slots for the items without a
  date: note search and consignment in the statement with week 3; campaign closing and photos of
  signed notes and payment proofs with week 5.

## 2026-11-06

- **Optional exchange rate on credit notes (D35):** Agrosoil's sales manager says some customers have
  no rate until they pay. A note starts from the fixed rate or the day's rate; ticking "Se define al
  cobrar" blocks the field, and the note then shows only US$, on screen and in its PDF. Cash notes
  still require a rate. The sheet conversion keeps blank rates blank and no longer asks for a default.
  Migration `0018_optional_note_exchange_rate`.
- **The exchange rate in force (D36):** the last one recorded in Cobros stays until replaced and is
  suggested everywhere, unless the customer has a fixed rate. Cobros shows the official rate with its
  date and a button to adopt it. Not applied by itself; to ask Agrosoil where its rate comes from.
- **What Agrosoil will send:** each engineer sends a customer list by Monday 9 November. The sales
  manager enters the debts herself once someone explains how, which needs the opening-balance screen
  (D29).
- **Week 3 merged into `main`** with what it has so far (developer's approval), to deploy to staging
  for the meeting of Saturday 7 November. Week 3's list for 9–13 November (2026-11-05, below) stays on
  `feature/week-3`.

## 2026-11-05

Getting week 3 ready to preview on Saturday 7 November (`feature/week-3`; not approved yet, nothing
on `main`).

- **`main` and week 2 merged into week 3.** The note, customer and statement screens keep week 2's
  look with week 3's actions. All checks passed after the merge.
- **Payments and charges** page and filter like the other lists (D32, D33), with search by customer
  or receipt number and the look and skeletons of D34. "Cobros" joins the menu.
- **Charge concepts (D24):** interest, price adjustment, notarized contract, other; only an
  adjustment can lower the debt.
- **Receipts keep their balances (D27)** and a concept that can be written or is built from what the
  payment was applied to. Migration `0017_charge_concepts_and_receipt_balances`.
- **Notes and receipts print like the paper forms (D26)**, compared with the photos of 28 October:
  logo, boxes, six-digit numbers, amount in words, long date, signature blocks. The statement PDF
  gets the letterhead too; it still said AGROSOY.
- **Home:** total debt and debt older than 90 days, a technician's own portfolio for technicians.
- **Returns and transfers leave the note's actions** until they gather several deliveries (D25).
- **Walked through in the browser**, on a separate local database (`agrosoy_s3_demo`): the sample
  sheet reconciles to the cent (US$ 31,932.00, no differences), then note → debt, payment → receipt
  and statement, adjustment → lower debt.
- **Left for 9–13 November:** printed receipt numbers and number ranges (D28), returns from several
  deliveries (D25), opening balances and cut-off date (D29), the company settings page, Agrosoil's
  customer list and real data.
- **To confirm with Agrosoil:** the second mobile number. The details it sent say 72142142 and its
  printed forms say 76662583; the documents use the former.

## 2026-11-04

- **Staging is on its domain:** `https://agrosoil.market-ia.shop`, with `main` at `fde4ea1` or later
  and port 3100 closed. Recorded in `deploy/server-log.md`, with what could only be checked from
  outside. The certificate expires on 31 January 2027 and nothing renews it yet (`deploy/README.md`,
  B5). This site also answers unknown names on the shared nginx; left as it is, with the fix noted.
- **Week 3's state, reviewed:** the base is built on `feature/week-3` but not approved. Left to do:
  - merge `main` in (14 files conflict), page and filter payments and charges, and bring the new
    look and skeletons to the week's own screens;
  - charge concepts (D24), receipt balances (D27), printed receipt numbers and the system's range
    (D28), company profile and PDFs like the paper forms (D26), returns and transfers from several
    deliveries (D25), and opening balances, historical notes and payments with a cut-off date (D29).

## 2026-11-02

- **Filters apply as they change (D33)** in products, customers and notes: no "Buscar" button,
  the search box waits for a 350 ms pause, selects apply at once, Enter still searches. The price
  sheet keeps "Ver". Week 3's lists (payments, charges, statements) get the same when it merges.
- **Agrosoil's look (D34):** colors from the logo, a green sidebar with the logo and sections,
  a branded login and a home page with shortcuts and counts; tables, lists, badges, buttons and
  fields restyled for every screen. The products list shows presentations as tags with their price,
  one row per product. "Precios" joins the menu.
- **Loading skeletons** on every screen, shaped like its content (same cards, columns and form
  rows) from `shared/presentation/skeletons.tsx`, so nothing jumps when the data arrives. Header
  buttons still wait for permissions. The products page drops its "Precios" button (now in the menu).

## 2026-11-01

- **The client is Agrosoil**, not Agrosoil: renamed in every screen, page title, document and doc.
  Technical names stay (`agrosoy-web`, databases, containers, staging) until a planned change.
  Exchange-rate examples say 12.00, the current rate, instead of 6.96.
- **Corrections from the developer's review of week 2** (`feature/week-2`):
  - **Dates as dd/mm/aaaa** in campaigns and notes, typed or chosen in the calendar (D31).
  - **New presentations propose the next free code** (new product, "Otra presentación", adding
    one on a product); codes, amounts, quantities and rates select their whole value on tap.
  - **Products list shows prices:** one line per presentation with the general price of the
    current campaign; zone prices stay on the prices page.
  - **Importing the list again updates prices and names by code** and shows each change before
    saving (D23). The developer's test file had saved 7.90; the prices page showed the old value
    because the hidden screen kept it.
  - **Screens start clean** after leaving them, and filters show what the list applies (D31).
  - **Choosing a customer on a note fills who receives** with the customer's name, NIT/CI and
    "Titular", still editable.
- **Pagination (D32):** customers, notes, products and the change log in pages of 20; phones
  append the next page while scrolling. The notes list had a page size but no way to reach page 2.
- **Deployed to staging** (`main` at `8186f36`, by the developer) for the business owner's demo.

## 2026-10-31

- **Week 2 merged into `main`** (developer's approval), after `main` → `feature/week-2`; week 3
  received both. Week 2's last items stay on `feature/week-2` and reach `main` the same way.
- **Small screens:** from 768px the modules sit in a sidebar; below, the header's menu button
  opens them in a drawer. Tables become one card per row (customers, users, change log, imports,
  statements, products, campaigns, notes).
- **Week 2's additions from Agrosoil's answers are built** (`feature/week-2`):
  - **Codes per presentation (D23):** Agrosoil's numbers ("001"), padded to three digits and
    unique; an empty code takes the next free one. The product's own number is gone. Migration
    `0011_presentation_codes` numbers existing presentations in creation order.
  - **Pieces** ("u", a bag of 50 sheets), outside the liter and kilo totals.
  - **Inactive products and presentations:** deactivated and reactivated, never deleted; they
    leave new notes and price sheets. The product list filters by status and finds codes.
  - **Product list import:** Productos > "Importar lista" reads `PRODUCTOS.xlsx` into a preview
    (new, existing, conflicts, findings to review) and then into products with Agrosoil's codes and
    the chosen campaign's general prices. Again creates nothing new. Checked with the real list:
    78 presentations of 57 products; the 3 "OTROS" rows are charge concepts (week 3).
  - **Copy prices from the previous campaign** on the price sheet: fills only empty prices and
    saves nothing until "Guardar precios".
  - **Notes:** who hands the product over (any active user, the technician by default) and the
    optional carrier (company, vehicle, driver's CI). Migration `0012_note_carrier`.
- **Next:** the customer list import when Agrosoil sends it; week 3 receives these changes with
  its migrations renumbered after `0012`.
- **The zone of work is chosen from the zones** (the customers' zones; Agrosoil's technicians work
  in the same two). Migration `0006_user_work_zone` replaces the text column with a reference;
  deactivated zones stay on the technicians who had them and show as "(desactivada)".
- In development, a schema change can leave the hot-reloaded database client with stale column
  names (Drizzle's casing cache); restart `pnpm dev` after migrations.
- **Week 2 branch:** `main` merged in; the week's migrations are now `0007_campaigns` to
  `0010_delivery_notes`.
- **Week 3 branch:** week 2 merged in; the week's migrations are now
  `0011_note_confirmation_and_ledger` to `0014_sales_import`.

## 2026-10-30

- **Agrosoil's answers and documents mapped into the design** (decisions D23–D30, glossary, domain
  model, roadmap): photos of the paper note (one form and one number sequence for delivery, return
  and transfer) and of the cash receipt, the product list (`PRODUCTOS.xlsx`: 81 codes per
  container, prices per liter/kilo or container, "OTROS" codes that are charge concepts) and the
  weekly travel-expense spreadsheet. Agrosoil won't share its full sales spreadsheets and will enter
  its own opening debts, so manual opening data becomes the main way to go live (D29). Customers
  arrive next.
- Answered: shared note numbering (D19) and interest (D24). Still open: MP/SV and what closes a
  consignment.
- Branches: `main` stays week 1; week 2 and week 3 stay on their branches and receive `main`'s
  changes by merge (week 1 → week 2 → week 3).
- **Users get a position, CI and (technicians) a zone of work** (D26, D30): optional fields on
  create, a new edit page at `/users/[id]` (name, position, CI, zone; username and role stay as
  created), shown in the users list. Migration `0005_user_profile`. Customer import still waits
  for the list.
- **Week 2 branch:** `main` merged in. Zone renaming and deactivation now sit beside customer
  properties, receivers and deactivation; the price sheet and the note form list deactivated zones
  too (marked), since their customers still need prices. Migrations shared with `main` keep their
  numbers and the week's own follow them, because Drizzle skips any migration older than the last
  one a database applied.
- **Week 3 branch:** week 2 merged in (with `main`'s changes); only the docs needed hand merging:
  decisions now run D1–D30 in order, and the domain model notes that returns and transfers are
  still built against a single note until D25 is implemented. The week's own migrations follow
  week 2's.

## 2026-10-29

- **Staging deployment adapted to the real server** (0.7 part 2, files ready; not deployed yet).
  The VPS is borrowed and already runs a shared nginx + certbot, so Caddy is dropped (D14
  updated): `deploy/compose.yaml` publishes no ports, names its containers `agrosoy-<environment>`,
  joins the shared `server-network`, and keeps the database on an internal network.
  `deploy/nginx/` holds the HTTP-only and HTTPS files for `agrosoy.solution-services-tech.com` in
  the server's style. Until the domain is decided, staging is reached at
  `http://38.242.145.246:3100` through `deploy/compose.ip.yaml`, turned on from `.env` (phase A);
  phase B (DNS, certificate, HTTPS, closing the port) is ready and documented. All deployment
  docs moved to `deploy/README.md`, numbered steps with their check and undo.
- On the server, two unused old projects that published ports 3300 and 3400 were stopped
  (`docker compose down`, volumes and folders kept for now).
- Decided: staging stays reachable by IP and port for the whole of phase A (no opening and closing
  per demo), and its domain is `agrosoy.solution-services-tech.com`. nginx gets the HTTP-only file
  in phase A (step A6), so once the DNS record exists only the certificate and HTTPS remain. The
  record will be requested from the server's admin later.
- **Staging is up** at `http://38.242.145.246:3100` (steps A1–A4): image `main` at 0dccd17,
  migrations applied, health OK, first administrator created.
- **Phase A complete:** daily backup at 03:15 server time (first dump checked), and the shared
  nginx serves `agrosoy.solution-services-tech.com` over HTTP to the app (`nginx -t` passed,
  reloaded, answers with our login redirect). The temporary administrator password was changed.
- `deploy/server-log.md` records every change made on the server (removed, added, shared
  components touched, pending, how to undo).
- **Next:** ask the server's admin for the DNS record (message in `deploy/README.md`, B1), then
  certificate and HTTPS (B2–B5).

## 2026-10-27

- **Zones can be renamed and deactivated** (requested for the week 1 demo). Renaming fixes typos
  and every customer shows the new name; deactivating stops offering the zone for customers while
  the ones that have it keep it (also when edited), since week 2's reference prices depend on
  zones. Never deleted; reactivable. The zones page shows each zone's customer count; the customer
  search can still filter by a deactivated zone. Audited.
- The week 1 demo runs against its own local database (`agrosoy_s1` in `.env.local`), so the
  test data of weeks 2 and 3 (database `agrosoy`) doesn't show up.

## 2026-10-26 (week 3, branch `feature/week-3`)

Branched from `feature/week-2` (not merged into `main` yet). Everything planned for week 3 is
built, each part tested in integration tests and in the browser:

- **Ledger and confirmation (M5, M7):** append-only customer ledger (a trigger rejects UPDATE and
  DELETE); confirming a note gives the next number (row-locked counter, D19) or keeps a paper
  note's printed number and debits its total; voiding (`notes.void`) reverses it on the void date.
  Notes are confirmed without stock until inventory exists (D18).
- **Collections (M6):** payments in US$ or Bs with their rate, receipt numbers, applied to a note,
  a campaign or the oldest debt first, overpayments kept as credit (D20); cash notes are confirmed
  with their payment; charges; the day's exchange rate, prefilled in notes and payments
  (`payments.manage`, "Cobranzas").
- **Account statement (M7):** portfolio and customer statements from the ledger with the
  spreadsheet's columns, per-campaign totals and aging (FIFO, 30/60/90/+90 days); spreadsheet
  previews moved to `/statements/preview`.
- **PDFs (D21):** delivery notes, receipts and customer statements with `@react-pdf/renderer`,
  with a "Compartir" button for the phone's share sheet.
- **Returns and campaign transfers (M5):** against the lines of a confirmed delivery note, up to
  what is left of each line; returns credit the original price, transfers move the debt to the
  new campaign at the new price.
- **Migration of sales and payments (M12, D22):** imported notes keep the sheet's numbers; the
  summary's payments go in on a cut-off date; reconciliation per customer; undo. With the real
  `ventas.xlsx` the 15 customers reconcile exactly (US$ 31.932,00) once all its products exist.
- Tests: 200 (unit and integration). CI runs on the branch.

**Next:** week 4 — warehouses, lots, kardex, transfers and counts (M8): confirming a note will
also take stock (D18), and lots arrive in note lines. Before go-live: Agrosoil's answers on note
numbering, MP/SV/Agrosoil and interest; the staging server; campaign closing (M4).

**Known debt:** a few repositories run queries in parallel (`Promise.all`) on one transaction's
client, which `pg` warns will stop working in pg 9; sequence them when touching that code.

## 2026-10-26 (week 2, branch `feature/week-2`)

- **Everything planned for week 2 is built** (ahead of the 2–6 Nov schedule), on its own branch
  until it is reviewed and merged into `main`:
  - **M4 campaigns:** summer and winter, non-overlapping dates, the current one by today's date in
    Bolivia.
  - **M3 catalog:** products with line, presentations (container or per liter/kilo), reference
    prices per campaign and zone with a general fallback.
  - **M2 rest:** customer page, properties and authorized receivers (deactivated, never deleted),
    portfolio history when the technician changes, deactivation.
  - **Import into real records:** sheets turn into customers and products (re-running creates
    nothing new); tested with `ventas.xlsx` (15 customers, 4-energy and Fulvin).
  - **Delivery-note drafts (start of M5):** `sales` module, `/notes` list, form and detail. The
    campaign comes from the date; the customer fills technician and receiver; prices are suggested
    from the zone's sheet; bonus and sample lines are free; totals in US$, Bs, liters and kilos.
    Drafts can be edited or discarded; nothing touches debts or stock until confirmation (week 3).
    Permissions `notes.view` (every role) and `notes.manage` (administration, management,
    technicians). Tested in the browser: create, edit (10 → 12 units, US$ 625 → 750) and the
    audit entries.
  - Fixed on the way: the change log named the property or receiver instead of the customer.
- **Next (week 3):** confirm notes with numbering and PDF, collections and exchange rates, the
  account statement from real records, and migrating sales and payments with reconciliation.
- **Week 2 starts on branch `feature/week-2`** (developer's request); `main` stays as the week 1
  demo version. CI now checks every branch and publishes the image only from `main`.
- **M1 completed:** editable permission matrix (`/users/permissions`, stored as differences from
  the defaults, administration fixed, only changed roles saved and audited) and the audit-log
  viewer (`/audit`, newest first, with the user and the name of what changed). `Actor` now carries
  its effective permissions; `audit_log.entity_id` became text so settings (roles) can be audited.
  Tested in the browser: granting "Importar planillas" to technicians shows the menu entry to them
  on their next request.
- **Week 1 status:** everything planned is done except the staging server (postponed). Next, by the
  roadmap: week 2 (M2 rest, M3 products and prices, M4 campaigns, import into real customers and
  products, delivery-note draft).
- **Spreadsheet import and statement preview (week 1):** import page for technicians' workbooks
  (`migration` module: header-based sheet reader, recomputed totals, findings in Spanish), and
  account statements by customer and per technician sheet (`receivables` view components meant to
  be reused by M7), with print/PDF from the browser. Verified with the real `ventas.xlsx`: 48 lines,
  15 customers, US$ 34.238,89 sold, US$ 2.306,89 collected, US$ 31.932,00 owed (6,7 % collected;
  the sheet's own formula says 32.318,89 because it skips two rows), 35 findings.
- Contract signed; the schedule in the roadmap holds (week 1: 26–30 October). The staging server
  (0.7 part 2) is postponed at the developer's request; work continues with the spreadsheet import
  and the account-statement preview.

## 2026-10-25

- **0.9 · Customers (M2, first part), the reference module:** register and edit customers with an
  automatic code, NIT/CI, phone, zone, technician and exchange-rate agreement; zones page; search
  by name, code or NIT/CI with a zone filter and pagination; technicians see their portfolio first
  and have read-only access. Tested in the browser as administrator and as technician. Fixed on
  the way: customers without a technician sorted before the technician's own (NULL ordering).
  **Next in M2 (week 2):** properties, authorized receivers, portfolio history, deactivation.
- **Next steps:** 0.7 part 2 (staging on the VPS, needs access), the account-statement preview
  with spreadsheet data, and the rest of M1 (editable permissions, audit-log viewer).
- **0.8 · Authentication and users (M1, first part):** Better Auth with username sign-in, login page,
  sign-out, `requireActor()` on every loader and action, proxy redirect without a session cookie,
  navigation filtered by permission, users page (create with a temporary password, reset password,
  deactivate and reactivate), forced password change at first sign-in, `pnpm users:first-admin`.
  Tested end to end in the browser and inside the Docker image. Fixed on the way: a repeated
  username was reported as a repeated email; after changing a password the re-render used the old
  Cookie header and Better Auth cleared the new session (now read from `cookies()`); `next build`
  failed without secrets; dev logs printed action arguments, including passwords (disabled).
  **Still in M1:** editable permission matrix and the audit-log viewer.
- **0.7 · Deployment, part 1 (no server needed):** standalone Docker image that runs migrations
  and then the server, `GET /api/health`, `deploy/` (compose per environment, `.env.example`,
  Caddy example, `backup.sh` with 30-day rotation and optional off-server copy), CI job that
  publishes the image to GHCR, and `docs/deployment.md`. Verified locally: migrations on start,
  health 200 with the database up and 503 with it down, backup dump readable by `pg_restore`.
  **Part 2 (pending, needs VPS access):** steps 1–7 of "First-time server setup".
- **0.6 · Shared kernel** (`src/shared/domain`): `Money` (bigint cents), `Quantity` (bigint
  thousandths, `times(price)` for line totals), `ExchangeRate` (4 decimals, BOB↔USD), half-up
  rounding, `DomainError` codes, text cleaning and the name comparison key; `validateInput` in
  `shared/application`. 37 unit tests.
- **Workflow change:** no branches or pull requests; steps are committed to `main` in order.
- **0.5 · Database:** Postgres 16 in Docker (`pnpm db:up`, port 5434) with an `agrosoy_test`
  database, Drizzle client with `getDb()` and `withTransaction()`, SQL migrations in `drizzle/`
  applied by `pnpm db:migrate`, the `audit_log` table and its `AuditTrail` port, and the
  integration-test harness (`*.int.test.ts`, tables emptied before each test). CI runs them
  against a Postgres service.
- **0.4 · Tooling**: stricter TypeScript (`noUncheckedIndexedAccess`), ESLint
  layer rules, Prettier with the Tailwind plugin, Vitest (unit project), `pnpm check`, GitHub Actions CI,
  `.githooks/commit-msg` that strips AI co-author lines, `CLAUDE.md` with the working rules.
- **0.3 · Design docs**: glossary, domain model, decisions D1–D16 and
  the roadmap. Open questions for Agrosoil are listed at the end of the glossary.
- **0.2 · Repository:** Next.js 16.4 base in the private repo `SOLUTI0N-TECH/agrosoy-web`.
- **0.1 · Clean start:** the first exploratory scaffold was removed; it is rebuilt step by step
  following the roadmap.
