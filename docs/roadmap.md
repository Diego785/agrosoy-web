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

| Week | Added                                                                                                                                                                            |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4   | Discounts on the interest or the capital owed, for negotiated cases (D49). Staging's zones become Norte and Este, with the places in Localidad (administration's data, no code). |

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
