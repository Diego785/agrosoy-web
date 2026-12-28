# Roadmap

Six one-week sprints, aligned with the schedule in the proposal. The contract is signed and week 1
starts on Monday 26 October 2026.

## How each week works

| When               | What                                                                            |
| ------------------ | ------------------------------------------------------------------------------- |
| Monday             | Planning (30 min): pick the demo goal and the issues for the week.              |
| Monday to Thursday | One task per working session, committed to `main` once `pnpm check` passes.     |
| Thursday afternoon | Freeze, full check, deploy to staging.                                          |
| Friday             | 30-minute demo to Agrosoil on staging. Feedback becomes issues for next Monday. |

An issue is **done** when its rules have tests, CI passes, it works on staging and
[progress](progress.md) mentions it.

## Weeks

| Week | Dates                        | Build                                                                                                                                              | Friday demo                                                                     |
| ---- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| S1   | 26–30 Oct                    | Foundation (steps 0.1–0.9 below), users and roles (M1), navigable account-statement preview with spreadsheet data                                  | Login, users, statement preview                                                 |
| S2   | 2–6 Nov (Mon 2 is a holiday) | Customers and portfolio (M2), products, presentations and prices (M3), campaigns (M4), import of customers and products, first delivery-note draft | Catalogs with real data                                                         |
| S3   | 9–13 Nov                     | Delivery notes with PDF (M5), collections and exchange rates (M6), account statement (M7), migration of sales and payments with reconciliation     | **Milestone: notes, collections and statement with real data** (second payment) |
| S4   | 16–20 Nov                    | Warehouses, lots, kardex, transfers and counts (M8), purchasing (M9)                                                                               | Inventory                                                                       |
| S5   | 23–27 Nov                    | Reports, exports and notifications (M11), travel allowances (M10), QA starts                                                                       | Reports                                                                         |
| S6   | 30 Nov–4 Dec                 | QA, final migration, production on Agrosoil's subdomain, training, acceptance                                                                      | **Final delivery** (third payment)                                              |

If the schedule slips, the milestone in week 3 keeps its scope; part of the 14 reports and the
travel-allowance module move first.

## Added after Agrosoil's answers (30 Oct 2026)

Each item goes on its week's branch and flows forward by merge; `main` receives a week once it is
approved (weeks 1 and 2 by 31 October). S2's items are built (31 October); S1's customer import
waits for Agrosoil's list.

| Week | Added                                                                                                                                                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1   | Users' position and CI, technicians' zone of work (D26, D30); import of Agrosoil's customer list once it arrives (D29)                                                                                                                                                                                      |
| S2   | Codes per presentation with Agrosoil's numbers, unit presentations, inactive products, import of `PRODUCTOS.xlsx` with its prices as general reference prices (D23); carrier and "handed over by" on notes (D26); copy reference prices from the previous campaign                                          |
| S3   | Note and receipt PDFs like the paper forms, company profile (D26); receipt balances (D27); printed receipt numbers and the system's own number range (D28); returns and transfers from several deliveries (D25); charge concepts (D24); opening balances, historical notes and payments, cut-off date (D29) |
| S4   | "Handed over by" defaults to the warehouse keeper; notes before the cut-off take no stock (D29)                                                                                                                                                                                                             |
| S5   | Travel allowances as weekly reports with approval, monthly limit and vehicles (D30)                                                                                                                                                                                                                         |
| S6   | Agrosoil loads its own data (customers, products, opening balances, consigned notes) with a guide, instead of the spreadsheet migration (D29)                                                                                                                                                               |

## Added after the meeting of 7 November 2026

Recorded on 10 November. The changes that the proposal doesn't cover (due dates, automatic
interest, commercial value of free lines, withdrawals) go to Agrosoil for written approval in a
document next to the proposal, as its section 14 asks.

| Week | Added                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3   | Due dates, extensions and overdue debt (D37); late-payment interest proposals (D38, to week 5 if week 3 runs short); bolivianos of every payment in the statement (D39); invoice number on confirmed notes and in the statement (D40); commercial value of free lines (D41); legal fees as a charge concept (D24); "Seguir el oficial" (D42); the spreadsheet import as the main way in (D43); zones Norte and Este and the customer's locality; voided notes out of the notes list unless filtered |
| S4   | Withdrawals held by the technician (D44), once Agrosoil's manager answers; the real warehouses (Cuatro Cañadas, San Pedro, San Pablo, Chiquitos; Yapacaní later); separate names for warehouse and campaign transfers                                                                                                                                                                                                                                                                               |
| S6   | Agrosoil imports its own full sheets (D43); opening balances only where there is no sheet                                                                                                                                                                                                                                                                                                                                                                                                           |

## Added after administration's audios and the customer lists (12–16 November 2026)

Administration's audios of 12 and 13 November settled interest (monthly, not once per due date) and
asked for payments to cover interest before capital. The eight technicians' customer lists arrived
on 16 November: 153 customers, listing only those who still owe. Everything here is free of charge
for Agrosoil; it goes into version 1.1 of the scope-change document for written approval.
Changes that the proposal's M2, M11 and M12 already cover are adjustments, not scope changes.

| Week | Added                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4   | Load the lists: zones Norte and Este, the eight technicians as users, the 153 customers cleaned (one customer in two lists stays one; estates become their owner's properties; localities written one way). CI and NIT as separate fields, a foreign CI keeps its "E-". Locality suggests the ones already used. Change the technician of several customers at once. Import: link a sheet's name to an existing customer and remember it; an imported note takes its sheet's technician. Debt and collections per technician follow the notes, not the customer's current technician; a payment owed to two technicians goes to the oldest note first |
| S5   | Monthly interest (replaces D38's once-per-due-date rule and migrations 0023/0025, which never reached staging): the month after the due date is free with 30 days' grace, then 3 % of the capital still owed at the end of each month, one proposal line per month. Payments cover interest before capital, and the statement shows the split. The customer's usual terms (cash or credit), suggested on new notes. The photo of the signed note (M5), sharing file storage with the travel-allowance receipts                                                                                                                                        |
| S6   | Before the import of full sheets: the name links above must be in place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Week 3's last gaps closed on 19 November: a cash note's payment takes a printed receipt number,
and a return asks who receives for Agrosoil and the carrier. The signed note's photo waits for S5,
where travel allowances bring the file storage both use. Waiting on Agrosoil: whether the month of
payment is charged, and the owners of the estates "Suelo Rico" and "Palmarito II". The 4.5 % was
answered on 21 November: always 3 % (D38).

## Added after the demo of 21 November 2026

Recorded on 23 November. The schedule runs a week behind, as the demo guide told Agrosoil:
inventory and purchasing (S4) are built 23–27 November, and reports and travel allowances (S5)
30 November–4 December. This week's work goes on `feature/week-4`.

| Week | Added                                                                                                                                                                                                                                                                                               |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4   | Discounts on the interest or the capital owed, for negotiated cases (D49). Staging's zones become Norte and Este, with the places in Localidad (administration's data, no code). The customer's name larger, with its NIT or else its CI, on notes, receipts and statements (asked on 25 November). |

## Week 4 in detail (23–27 November 2026)

Mapped on 23 November. Week 4 is inventory (M8) and purchasing (M9) as the proposal describes them
(sections 6 and 7), with what the scope change v1.1 and the roadmap rows above added: real
warehouses, two kinds of transfer, withdrawals held by the technician (D44), notes that take stock
(D18, D29) and "handed over by" defaulting to the keeper. Nothing reaches staging until the whole
week is done; then week 4 (with D49) is deployed in one go.

**Done:** discounts on interest or capital (D49); steps 1–10; the closing up to the merge, with the
technician's page and the browser pass as a keeper and a technician; `main` merged in with the
hotfix (D60) and the migrations, now 0031–0038, rehearsed again on 27 November; the developer's
browser pass and its two fixes (D61), then merged into `main` and deployed to staging on 1 December;
the demo guide on 2 December.

**Agrosoil supplies, without blocking the build:** its warehouses and each one's keeper; the
manager's answer on who may take product out (D44); the physical count of each warehouse before
go-live; minimum stock where it wants alerts.

**Defaults this week decides, each recorded as a decision when it is built:**

- **Purchases enter the warehouse the purchase names.** The proposal said "central", but Agrosoil
  has two large warehouses (San Pedro in the north, Cuatro Cañadas in the east) and no central one.
- **Withdrawals are a permission**, `inventory.withdraw`, which every technician and keeper gets by
  default. If the manager says only keepers take product, administration takes it from technicians
  in Usuarios → Permisos; no code changes. The warehouse's keeper confirms each withdrawal.
- **Inventory starts on a day administration sets** ("Inventario desde"), as interest has its
  "Desde": notes dated before it never move stock (D18, D29), and each warehouse's first approved
  count is its opening stock.
- **A lot is a code and an expiry date per presentation.** Stock whose lot nobody knows goes under
  "S/L" (sin lote), so an opening count never gets stuck. An expired lot warns on a delivery but
  doesn't block it (proposal, section 7).
- **A delivery note says where its product comes from:** a warehouse, or what its technician holds
  after a withdrawal (D44). A return says which warehouse gets the product back.
- **Minimum stock is optional**, per presentation and warehouse.

**Build order.** Each step ends with its tests and `pnpm check`; the keeper's control (steps 1–5)
comes first because the meeting of 7 November called it the most important thing of the week.

| #   | Piece                      | What it includes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Warehouses and permissions | Almacenes: name, zone, keeper, active; administration manages them. Permissions `inventory.view` (every role), `inventory.manage`, `inventory.withdraw`, `inventory.count`, `purchases.manage`, with each role's defaults (D3).                                                                                                                                                                                                                                                                                               |
| 2   | Lots, kardex and balances  | Lots (presentation, code, expiry). Append-only stock movements: `opening`, `purchase_receipt`, `delivery`, `return`, `transfer_out`, `transfer_in`, `withdrawal`, `withdrawal_return`, `count_adjustment`, each with its document, user and date (D6). Balances per warehouse × lot and per technician × lot, updated in the same transaction, never below zero by a database check (D7). The "Inventario desde" setting.                                                                                                     |
| 3   | Stock and kardex pages     | Inventario: stock per warehouse (presentation, lot, expiry, quantity), what is in transit and what each technician holds; lots expiring within 30, 60 or 90 days and stock below its minimum marked. Kardex of a presentation in a warehouse, with its running balance and links to each document. Technicians and keepers see every warehouse (proposal, M1).                                                                                                                                                                |
| 4   | Counts and opening stock   | Administration opens a count for a warehouse. The keeper enters what is there, by presentation and lot, from the phone and without seeing the system's figures; lots not in the system can be added. Administration sees the differences and approves them with a reason: `count_adjustment` movements, or `opening` ones on the warehouse's first count.                                                                                                                                                                     |
| 5   | Notes take stock           | A delivery note names its warehouse, or its technician's holdings, and each line its lot, suggesting the earliest expiry with stock. Confirming writes the movements in the same transaction; more than there is is rejected; an expired lot warns. A void reverses them. A return names the warehouse it goes back to, into the lot of the line it returns. Campaign transfers move no stock; free lines do. "Entregado por" defaults to the keeper. Notes dated before "Inventario desde", and imported ones, move nothing. |
| 6   | Withdrawals (D44)          | Retiros: warehouse, technician, date, lines (presentation, lot, quantity). The product moves to the technician's holdings; the keeper confirms it, and an unconfirmed one stays marked. What is not sold comes back to a warehouse. Per technician: what they hold, since when, and which notes covered it.                                                                                                                                                                                                                   |
| 7   | Warehouse transfers        | "Traspaso entre almacenes", apart from "Traspaso de campaña" everywhere. The origin ships (in transit); the destination's keeper receives it and reports what didn't arrive, which stays recorded for administration. Voided only before it is received. Transfers unreceived after 3 days are flagged.                                                                                                                                                                                                                       |
| 8   | Suppliers and purchases    | Proveedores (name, NIT, phone, contact). Compras: date, supplier, receiving warehouse, cash or credit, exchange rate, invoice number, lines (presentation, lot and expiry, quantity, US$ unit price). Confirming receives the stock; a void reverses it while the stock is still there. The list filters by supplier, product and dates.                                                                                                                                                                                      |
| 9   | Home page                  | What waits for each person: transfers to receive, withdrawals to confirm, counts to enter or approve, lots about to expire, stock below its minimum.                                                                                                                                                                                                                                                                                                                                                                          |
| 10  | Customer on the documents  | Asked on 25 November. Notes, receipts and statements, on paper (PDF) and on screen, head with the customer's name larger and, under it, "NIT 1023456028", or "CI 4567890" when there is no NIT, saying which one it is; nothing when the customer has neither. Today notes and receipts print "NIT o C.I." without saying which, and statements print neither.                                                                                                                                                                |
| 11  | Close the week             | Decisions, domain model, glossary and progress; browser check of every flow; the week's migrations rehearsed on a copy of staging; `feature/week-4` into `main`; deploy; the demo guide.                                                                                                                                                                                                                                                                                                                                      |

**Left for week 5 (S5), with the reports:** email notifications (expiring lots, minimum stock,
transfers unreceived, debt over 90 days), and reports 9–13 as Excel and PDF exports (stock per
warehouse, kardex, expiring products, count differences, purchases with the cost comparison). If
week 4 runs short, the minimum-stock alert and the purchase filters move there too; steps 1–7 don't.

**Waiting for a go-ahead, not in the plan:** a campaign transfer's "Pasa a" choice (proposed on 20
November).

## Week 5 in detail (30 November–4 December 2026)

Mapped on 2 December, after week 4 reached staging on 1 December, so three working days are left.
Week 5 is the proposal's reports and notifications (M11: 14 reports exportable to Excel and PDF,
alerts by email) and travel allowances (M10, as D30 describes), with the photo of the signed note
(M5) and of a payment's proof (M6), which share their file storage. QA starts with it. Already built
in earlier weeks, so not in this map: the scope change's monthly interest, payments covering
interest first and usual payment terms (D38, D45, D48), and the note search by number, customer,
technician, product and date. This week's work goes on `feature/week-5`, from `main`.

**Defaults this week decides, each recorded as a decision when it is built:**

- **One "Reportes" section** in the menu, one page per report. Each page has the proposal's filters
  that apply to it (campaign, dates, technician, zone, customer, product) and two buttons, Excel and
  PDF, that export exactly what the filters show. Technicians see only their own figures, as in
  their portfolio (D46); administration and management see everything.
- **Amounts in US$**, as the ledger keeps them. Income (report 4) also shows the bolivianos received,
  as receipts do. Liters and kilos come from each presentation's content.
- **Excel exports are plain tables:** one sheet, a header with the report's name, filters and date,
  and numbers stored as numbers, so Agrosoil can keep working them in Excel. **PDFs** carry the
  documents' letterhead.
- **Expiry at 30, 60 and 90 days** in report 11; the home page keeps 30.
- **Photos are kept in the database,** reduced in the browser before uploading (about 1,600 px,
  JPEG). Nothing changes on the server and the backups include them. If they grow past what the
  backups handle comfortably, they move to object storage without changing the screens.
- **Email through an SMTP account set in the server's `.env`.** Without one, notifications stay in
  the app and nothing fails.
- **One email a day per person, at 7:00 Bolivia time,** only when something waits for them, instead
  of one per event. Keepers get their warehouses' lots expiring within 30 days, products below their
  minimum and transfers to receive. Administration gets transfers more than 3 days in transit and
  customers with overdue debt: overdue after the campaign's due date or the customer's extension
  (D37), instead of the proposal's 90 days. The app sends it itself once a day and records it, so a
  restart doesn't send it twice; users without a real email get none.
- **Travel allowances in bolivianos**, one report per technician and week (Monday to Saturday), with
  the states, categories, advance and monthly limit of D30. The limit (Bs 4,800 by default) is per
  technician and editable; a vehicle has a plate or name and a person in charge.

**Done:** step 0 (2 December); step 1 with report 1 (2 December); step 2 with reports 2–8 (2 December);
step 3 with reports 9–13 (2 December); step 4 with the notifications (2 December, D66); step 5 with files and photos (3 December, D67);
step 6 with travel allowances and reports 14–15 (3 December, D68); step 7's browser pass and migration rehearsal (3 December).

**Build order.** Each step ends with its tests and `pnpm check`.

| #   | Piece                               | What it includes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Leftovers from week 4               | Week 4's inventory forms and the hotfix's two forms also start clean when their screen is hidden, as D31 says (`resetOnLeave`; they missed it), and D61 is reworded as completing D31: a page opened from a link starts from what the server sends. The demo guide for week 4.                                                                                                                                                                                                                                                                                 |
| 1   | Reports frame                       | Reportes in the menu; a shared filter bar; Excel (`exceljs`) and PDF (`@react-pdf/renderer`) exports through route handlers that read the same filters; the `reports.view` permission with each role's default, technicians limited to their own figures.                                                                                                                                                                                                                                                                                                      |
| 2   | Sales and collections (reports 1–8) | 1 Technician's summary per campaign: net sales, sales without agrochemicals, cash and credit, collected, percent collected and total debt (the commission base). 2 Receivables by customer, technician, zone and campaign, with aging and the overdue amount. 3 Customers with debt and customers paid up. 4 Income by payment method, per day, week or month. 5 Sales by product and line: quantity, liters or kilos, US$. 6 Zones and technicians compared. 7 Returns and campaign transfers. 8 Bonuses and samples, with their reason and commercial value. |
| 3   | Inventory and purchasing (9–13)     | 9 Stock per warehouse by product and lot, in transit included, and what each technician holds with their withdrawals still to confirm (the keeper's report asked for on 7 November). 10 Kardex. 11 Expiring within 30, 60 and 90 days, per warehouse. 12 Count differences: shortages and surpluses per warehouse and keeper, over time. 13 Purchases per supplier, product and period, with each product's cost compared across suppliers and periods. Built on week 4's queries.                                                                             |
| 4   | Notifications                       | Customers with overdue debt in administration's "Pendientes"; the daily email (SMTP, the 7:00 run, the record of what was sent); a button for administration to send itself a test.                                                                                                                                                                                                                                                                                                                                                                            |
| 5   | Files and photos                    | A files table; upload with the reduction in the browser; a file served only to whoever may see its document. A confirmed delivery note takes the photo of the signed paper (M5), and a payment the photo of its proof (M6); both show it.                                                                                                                                                                                                                                                                                                                      |
| 6   | Travel allowances (M10, D30)        | Vehicles; each technician's monthly limit; the weekly report: header, expenses by category with their receipt photos, cash advanced, amount reimbursed or returned; draft → submitted → approved → paid, with who and when. The weekly form as a PDF to sign, the monthly summary by category and week, the monthly cost per vehicle, and report 14.                                                                                                                                                                                                           |
| 7   | Close the week                      | Decisions, domain model, glossary and progress; QA of every flow in the browser; the week's migrations rehearsed on a copy of staging; `feature/week-5` into `main`; deploy; the demo guide.                                                                                                                                                                                                                                                                                                                                                                   |

**If the week runs short:** the reports and their exports (steps 1–3) and the notifications in the
app come first, for Friday's demo. The email, the photos and travel allowances (steps 4–6) move to
Monday 7 and Tuesday 8 December, before week 6's QA, as the schedule's rule says: part of the
reports and travel allowances move first.

**The developer supplies:** an SMTP account (provider and sender address) for the server's `.env`.

**Agrosoil supplies, without blocking the build:** real email addresses for keepers and
administration; each technician's monthly limit if it isn't Bs 4,800; its vehicles and who is in
charge of each. Its current travel-allowance spreadsheet is migrated in week 6 with the rest
(M12).

## Scope change 1: legal collection (weeks 7–8, 14–24 December 2026)

Requested by administration on 4 December 2026 for customers the legal department collects from;
quoted at Bs 2,000 (half on approval, half on delivery). Built on `feature/legal-collection`, from
`feature/week-5`, and merged once Agrosoil approves it. D74 records the rules.

- **First version (5 December):** cases, past months' interest, payment agreements covering capital
  first, the case on the statement, the plan of payments, installments on Inicio and in the daily
  email, report 16.
- **Second version (28 December),** after administration's audios and spreadsheet of the 24th:
  interest by the day, a rate and an exchange rate per case, one-step registration of debts that
  aren't in the system, payments applied to legal collection, the lawyer's role, technicians without
  the debt that went to legal, report 17.

## Hotfix of 26 November 2026: correcting what a sheet brought in

Asked by administration on 26 November, in two audios and a screenshot of note "N.º 12333 (de
planilla)" (Solfiagro, winter 2026, 300 L of Fulvin 40-22 20 L at US$ 7.88):

- nothing a sheet brought in can be changed afterwards: not its notes, payments or returns;
- a technician sold at 36 what the system has at 37, and the customer complained;
- the system keeps prices with 2 decimals while Excel keeps 3 to 5 so that totals come out right,
  so the debt doesn't match the sheet;
- importing the whole sheet again for one customer isn't worth it. For today's urgent statement,
  administration undoes the sheet and imports it again corrected.

It goes out on its own, ahead of week 4, because staging already holds real imported sheets.

**Why, in the code:**

- A confirmed note is never edited (D6); the way out is voiding it. The note's page shows "Anular"
  only to notes with a system number, and an imported note keeps the sheet's number instead, so it
  has no button. That is a bug: the void itself accepts imported notes.
- The import reads the price with 2 decimals and recomputes each line as quantity × rounded price;
  a sheet total that differs is only reported as a warning (`LINE_TOTAL_MISMATCH`). 300 L at
  7.88 makes 2,364.00 where Excel's 7.8833… makes 2,365.00. Importing again rounds the same way.
- The sheet's payments and returns become ledger entries per customer (source `import_batch`); only
  "Deshacer" on the whole sheet reverses them.

**What the hotfix does (D60, numbered after week 4's D49–D59):**

| #   | Piece                               | What it includes                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | "Anular" on imported notes          | The button shows for them too and names "N.º 12333 (de planilla)"; a payment it cancels names the sheet's number instead of "N.º null". Undoing the sheet later skips notes already voided (already true).                                                                                                                                                                                                                            |
| 2   | Prices with up to 4 decimals        | A note line keeps its unit price with up to 4 decimals, typed or imported; its total rounds to the cent. The import keeps the sheet's price as written and, where the sheet has a line total, that total, so each note adds up to what Excel shows. Campaign price sheets stay at 2 decimals. Migration: `unit_price` numeric(14,4) on note lines and imported lines; returns and campaign transfers value lines with the same price. |
| 3   | Correct an imported note            | On a confirmed imported delivery, "Corregir" lets administration (`imports.manage`, whoever imports) change each line's quantity and unit price, with a reason. The note keeps its sheet number, date, customer and campaign; free lines (bonus, sample) keep price 0. Refused while the note has confirmed returns or campaign transfers, as voiding is.                                                                             |
| 4   | The debt follows the note           | The note's delivery entry is reversed and the new total posted, both dated the note's own date, so balances, aging and interest from then on use the corrected amount; the ledger stays append-only (D6) and the change log keeps the old and new prices and the reason. The statement shows the corrected lines once (the reversed pair stays off it).                                                                               |
| 5   | Correct a sheet's payments, returns | On "Conciliación con la planilla", each customer's row opens what the sheet brought in for them besides notes: its payments and returns, each with its date and amount. Administration changes an amount with a reason; that entry is reversed and posted again with the same date and kind. Today only undoing the whole sheet can.                                                                                                  |
| 6   | It shows                            | The note's page: "Corregida el 26/11/26 por YANINE: motivo"; the conciliation marks corrected customers. Interest already confirmed on an old amount is not recalculated; an "Ajuste de precio" covers it if needed.                                                                                                                                                                                                                  |
| 7   | Tests, check and ship               | Unit and integration tests; a browser check on a copy of staging; `hotfix/imported-note-correction` into `main` with the developer's OK and deployed alone (week 4's migrations don't go with it); then `main` merged forward into `feature/week-4`. Migrations: three nullable columns on `delivery_notes` (corrected at, by, reason), and the price's 4 decimals. About a day, plus the deploy.                                     |

**Built and deployed to staging on 26 November** (D60); merged forward into `feature/week-4` on
27 November, with week 4's migrations renumbered 0031–0038 after its 0030.

**Left as it is:** notes with a system number are printed and handed over, so they are still voided
and done again; the correction is for imported notes only. Notes already imported keep the price
they were imported with; a sheet imported again after the hotfix comes in with Excel's decimals.

**Until it's deployed:** a wrong price or amount is fixed in the Excel, the sheet undone and imported
again (what administration does on 26 November); the cents a rounded price still leaves are balanced
with an "Ajuste de precio" in Cobros → Cargos (credit to lower the debt, debit to raise it).

## Foundation steps (week 1)

| Step | Content                                                                           | Status                            |
| ---- | --------------------------------------------------------------------------------- | --------------------------------- |
| 0.1  | Remove the first exploratory scaffold                                             | Done                              |
| 0.2  | Repository and Next.js base                                                       | Done                              |
| 0.3  | Glossary, domain model, decisions, roadmap                                        | Done                              |
| 0.4  | Tooling: strict TypeScript, ESLint layer rules, Prettier, Vitest, CI, commit hook | Done                              |
| 0.5  | Local Postgres in Docker, Drizzle, migrations, audit log                          | Done                              |
| 0.6  | Shared kernel: `Money`, `Quantity`, `ExchangeRate`, errors, text normalization    | Done                              |
| 0.7  | Staging on the VPS: Docker image, shared nginx, backups, deploy from CI           | Done; certificate renewal pending |
| 0.8  | Authentication and roles with Better Auth (M1)                                    | Done                              |
| 0.9  | Customers as the reference module for the rest                                    | Done                              |
