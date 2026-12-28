# Domain model

How Agrosoil's business works in this system. Read this before touching sales, collections or
inventory code. Terms follow the [glossary](glossary.md); the reasons behind the design are in
[decisions](decisions.md).

## Principles

1. **Nothing is deleted or edited after it counts.** A confirmed document is voided with a reason,
   and voiding writes reversing entries. History always adds up.
2. **Balances are derived, never typed.** Customer debt is the sum of ledger entries; stock is the
   sum of stock movements. Nobody edits a balance by hand.
3. **One document, one transaction.** Confirming a delivery note takes the stock, charges the debt
   and records the audit entry together, or none of it happens.
4. **Money is exact.** Amounts are integer cents (`Money`), quantities are integer thousandths
   (`Quantity`), exchange rates have four decimals (`ExchangeRate`). No floating point.
5. **Every operation stores its own exchange rate, once it is agreed.** Prices and debt are in US
   dollars; the rate agreed for that operation is kept with it so bolivianos can always be
   reconstructed. A credit note can leave it for the payment (D35); a payment always has one.
6. **Every command has an author.** Each write records user, date and time in the audit log.

## Modules

| #   | Module                    | Code folder                  | Owns                                                                       |
| --- | ------------------------- | ---------------------------- | -------------------------------------------------------------------------- |
| M1  | Users, roles and audit    | `identity`, `shared/audit`   | users, sessions, role permissions, audit log                               |
| M2  | Customers and portfolio   | `customers`                  | customers, zones, properties, authorized receivers, technician assignments |
| M3  | Products and prices       | `catalog`                    | products, presentations, lots, reference prices                            |
| M4  | Campaigns                 | `campaigns`                  | campaigns and their closing summary                                        |
| M5  | Delivery notes            | `sales`                      | delivery, return and campaign-transfer notes, numbering, PDF               |
| M6  | Collections               | `collections`                | payments, allocations, charges, receipts                                   |
| M7  | Account statement         | `receivables`                | the customer ledger and statements                                         |
| M8  | Inventory                 | `inventory`                  | warehouses, stock movements, stock balances, transfers, counts             |
| M9  | Purchasing                | `purchasing`                 | suppliers, purchases                                                       |
| M10 | Travel allowances         | `travel-allowances`          | weekly expense reports, approvals, monthly limits, vehicles                |
| M11 | Reports and notifications | `reporting`, `notifications` | read models, exports, alerts                                               |
| M12 | Migration                 | `migration`                  | spreadsheet import, review findings, statement preview                     |
| —   | Files                     | `files`                      | stored photos: a note's signed copy, a payment's proof (D67)               |

Modules change each other's data only through their `application` layer (use cases and ports),
never by writing another module's tables. Read models may join across modules (the customer list
shows the technician's name) and foreign keys may point across them. M5 is the main orchestrator: confirming a note calls
inventory (M8) and receivables (M7) inside one transaction.

## Users (M1)

- One user per person with a role; permissions per role are editable by administration.
- Optional **position** ("Ejecutivo de ventas") and **CI**, printed on notes, receipts and travel
  reports (D26), and for technicians a **zone of work** (D30).
- Someone of another role can be marked **"También vende"** (D72): they are chosen as a technician in
  customers, notes, withdrawals and reports, with their own role's permissions.

## Customers (M2)

- **Customer:** automatic `code` (a number shown as 042; searching "42" also finds it), name,
  NIT or CI, phone, zone (Agrosoil works with two, Norte and Este), locality (the technician's own
  area within the zone, optional), properties, assigned technician, exchange-rate agreement
  (`fixed` with its rate, or `daily`; a database check keeps the two consistent), active flag.
- Administration and management edit customers; every role can look them up, and technicians see
  their own portfolio first.
- Names are unique after normalization (case, accents and spacing ignored; ñ kept), so the
  spreadsheet's "Proan K Rapid" / "Proan k rapid" kind of duplicate can't happen. Namesakes are
  told apart in the name itself.
- **Portfolio:** a customer has one technician at a time, who looks after them today. Changing it
  keeps the history (assignments have a start and end date); past documents keep the technician
  they had. A customer may have none. Debt and collections per technician follow the notes (D46).
- **Authorized receivers:** name, CI and position or kinship. A delivery records who received.
- **Import (D29):** Agrosoil's customer list is loaded into a preview, matched by normalized name,
  and saved once reviewed; nothing is created twice.
- **Aliases (D47):** other ways the sheets write a customer's name. Imports find the customer by
  them; the conversion suggests similar registered customers for a new name.
- **CI and NIT (D48):** separate and optional; a foreign CI keeps its "E-". Usual payment terms
  (cash or credit) are suggested on new notes. Notes, receipts and statements head with the
  customer's name, larger, and the NIT, or the CI without one, saying which (D59).

## Products and prices (M3)

- **Product:** name and line; it groups its presentations.
- **Line (D70):** a list administration keeps, starting with Agroquímicos and Fertilizantes. A line
  marked as agrochemicals is left out of "Ventas sin agroquímicos" (report 1). Lines are renamed or
  deactivated, never deleted.
- **Presentation (D23):** Agrosoil's **code** ("001"), content and unit (20 L, 250 ml, 25 kg, 50
  units…) and sale unit: the price is either per liter/kilo or per container (frasco, bolsa,
  sobre). Each note line knows its total liters or kilos.
- Products and presentations no longer sold are deactivated, never deleted.
- **Lot:** lot number and expiry date. Stock is held per warehouse **and lot**.
- **Reference price:** US dollars per sale unit, per campaign × zone × presentation, with a
  general price (no zone) used where a zone has none. Agrosoil enters them when a campaign starts;
  the product list's prices load as the general ones. The technician records the negotiated price
  on each line; the reference is a suggestion.
- **Catalog import (D23):** Agrosoil's product list (code, name with the container in brackets,
  price, price unit) is read into a preview that groups presentations under their product and
  flags what needs a decision; its "OTROS" rows are charge concepts, not products (D24).
- Products are picked from the catalog, never typed, so each product has exactly one name.

## Campaigns (M4)

- `summer` or `winter` plus year, with start and end dates (its sales period; campaigns never
  overlap); one is the current campaign.
- Every note, payment and ledger entry belongs to the campaign its date falls in, which gives the
  per-campaign breakdown of debt. A note can instead take the campaign right before or right after
  its date's while that one is open: zones change season on different days, the north still
  delivering winter product when the east has started summer (D37).
- **Due date (D37):** when the campaign's debt has to be paid, 30 November for winter and 31 May of
  the next year for summer by default; administration can move it, and can give one customer a
  later date for one campaign (an extension, with a reason). Past it, what is still owed in that
  campaign is **overdue**.
- **Late-payment interest (D38):** month by month. A campaign's debt runs from the first whole
  month after its due date (or extension) plus the grace days (30 by default: December free for
  winter). When a month ends with capital owed, the system proposes 3 % of that capital (interest
  and voided documents left out), from the day administration says interest starts.
  Administration charges or waives each month; a decided month is never proposed again. The charge
  is dated on the month's last day.
- **Interest first (D45):** a payment covers the interest owed at the time before capital; the
  statement shows the split on each payment and the interest still owed in each campaign.
- **Closing** a campaign is done by hand, never by its dates (D37), and can be undone. It blocks new
  documents dated in it, taking it on a note and new charges in it, except campaign transfers out
  of it; its debt is still collected. Its summary (sales, collected, pending debt, consigned
  product) is still to build.

## Delivery notes (M5)

A note has a header and lines.

- **Header:** number, type, date, customer, property, campaign, technician, warehouse, payment
  terms (`cash` / `credit`), agreed exchange rate (optional on credit, D35), receiver (name, CI,
  position or kinship),
  person who hands over (name, position, CI), carrier (company, vehicle, CI), observations,
  optional SIN invoice number (administration can add it after confirming, also one number to
  several notes, D40), photo of the signed paper copy (D67).
- **PDF (D26):** printed like the paper form, one layout for the three types with the type's box
  checked.
- **Historical notes (D29):** paper notes dated before the cut-off date, typed with their printed
  number; they post their debt but never move stock.
- **Line:** presentation, lot, quantity, unit price in USD with up to 4 decimals (D60), line total
  rounded to the cent, and a free-of-charge flag with its reason (`bonus` or `sample`). A free line
  keeps its unit price as its commercial value and totals 0 (D41).
- **Imported notes (D60):** voided one by one like any note; a confirmed imported delivery is also
  corrected (quantities and prices, with a reason), its debt reversed and posted again at the
  note's own date.
- **States:** `draft` → `confirmed` → `voided` (with reason). Only drafts can be edited.
- **Corrections (D69):** administration corrects a confirmed delivery's quantities, prices and
  campaign, with a reason, instead of voiding it and typing it again. Its debt is reversed and
  posted again at the note's own date; a note that took stock gives back and takes again what
  changed in each lot, on that date. Customer, date, products and lots still need a void.
- **Numbering (D19, D28):** one gapless counter, shared by the three types, given on confirmation.
  Paper notes typed in later keep their printed number; the counter skips numbers already taken and
  a repeated number is rejected. A voided note's printed number can be typed again on the note that
  replaces it, but the counter never gives it. Administration sets where the counter starts: the
  system's own numbers go in a range the paper pads won't reach.

### What confirming a note does

| Note type                      | Stock (M8)                                    | Customer ledger (M7)                                                                            |
| ------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Delivery, credit               | − quantity from warehouse + lot               | **debit** total, in the note's campaign                                                         |
| Delivery, cash                 | − quantity from warehouse + lot               | **debit** total and **credit** the payment recorded in the same step                            |
| Delivery, free-of-charge line  | − quantity                                    | nothing for that line                                                                           |
| Return (against earlier lines) | + quantity to the warehouse                   | **credit** quantity × the price of the line it gives back                                       |
| Campaign transfer              | nothing (the product stays with the customer) | **credit** in the old campaign at the old price, **debit** in the new campaign at the new price |
| Void of any of the above       | the exact reverse movements                   | the exact reverse entries                                                                       |

Rules:

- **Stock (D54):** from "Inventario desde" (D51), a delivery takes each line's lot from its
  warehouse, or from what its technician took out (D44); it can't take more than is there, and an
  expired lot warns without blocking. A return brings its lines back into the warehouse it names, in
  the lot each left with ("S/L" when it took none). Notes dated before the start, and imported ones,
  move nothing.
- Returns and campaign transfers take lines from the confirmed deliveries of the same customer and
  campaign, and from the campaign transfers into it (D25), and are saved already confirmed (with
  their number, or the printed one). Each line can be returned or transferred only up to what is
  left of it: received minus what confirmed returns and transfers already took. This is the
  customer's consigned quantity of that line.
- A return is credited in the campaign its lines come from, dated the day of the return.
- A transfer is dated in the new campaign (a different, open one); it credits the old campaign at
  the delivered price and charges the new one at the new price (suggested from the new
  campaign's reference prices). Free lines owe nothing, so they are not transferred.
- A note with confirmed returns or transfers taken from it is voided only after them.

## Collections (M6)

- **Payment:** date, customer, amount, currency (`USD` or `BOB`), exchange rate, USD equivalent,
  method (`cash`, `transfer`, `qr`, `in_kind` with description and agreed value), reference,
  receipt number (the next one, or the printed one of a paper receipt, D28).
- **Allocation (D20):** a payment is applied to a specific note, to a campaign, or by default to
  the oldest debt first (campaigns in order of their start). What is left after every campaign is
  settled stays as a credit in favor in the campaign of the payment date. Each allocation is a
  **credit** entry in that campaign.
- **Receipt (D19, D26, D27):** its own counter; printed like the paper receipt, with the amount in
  words, the concept, and the customer's balance before and after the payment as it was when it
  was recorded.
- **Cash note:** confirming it records its payment at once, in the currency paid, for exactly the
  note's total (in bolivianos: total × the note's rate). Voiding the note voids that payment.
- **Exchange rate (D36):** suggested from the customer's fixed rate or, without one, the rate in
  force: the last one administration recorded, typed or taken from the official rate. With
  "Seguir el oficial" on, the official rate becomes the rate in force each day (D42).
- **Charge (D24):** entered by administration with a concept (interest, price adjustment,
  notarized contract, legal fees, other) and a reason, in an open campaign. A price adjustment can
  also lower the debt. Interest also comes from the proposals of D38. Payments and charges are
  voided with a reason, never deleted.
- **Discount (D49):** administration takes off part of the interest or of the capital a customer
  owes in a campaign, in US$ or as a percent, never more than was owed on its day. Stored as a charge
  that only credits (`interest_discount`, `capital_discount`) and listed in Cobros → Descuentos. A
  discount on interest leaves capital, and the next months' interest, as they were.
- **Who records payments:** administration only. It checks that a transfer arrived and that cash
  reached the office before recording them (meeting of 7 November 2026).
- A payment in bolivianos stores both amounts: `usd = bob ÷ rate`, rounded half up to the cent.
- **Proof (D67):** an optional photo of the transfer, deposit slip or check, added on the receipt's
  page by administration.

## Receivables ledger and statement (M7)

The **ledger** is an append-only table of entries:

| Field              | Meaning                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| customer, campaign | whose debt and in which season                                                                                         |
| date               | business date of the operation (Bolivia time)                                                                          |
| kind               | `delivery`, `return`, `payment`, `charge`, `campaign_transfer_out`, `campaign_transfer_in`, `opening_balance`          |
| amount (USD)       | positive = debit (they owe more), negative = credit (they owe less)                                                    |
| source             | the document that produced it (note, payment, charge, migration batch)                                                 |
| reverses           | on the entries a void writes: the entry they cancel. They keep its kind, so a voided delivery nets out of "deliveries" |

- **Balance** of a customer = sum of amounts; per campaign = sum filtered by campaign.
- The **statement** keeps the columns Agrosoil uses today: deliveries, payments, returns, balance,
  and status `settled` (balance 0 or in favor) or `owing`, per campaign and in total, plus the
  dated detail (each note line, receipt and charge) and the consigned product. Charges, opening
  balances and campaign transfers add an "others" column only when there are any. Voided
  documents and their reversals are left out of the detail; they add nothing (D6).
- In the detail, each payment shows its amount in bolivianos with its rate (D39) and each note its
  invoice number, when it has one (D40). Next to the total, the statement shows what is overdue
  (D37) and the debt in bolivianos: what is left of each note at its own rate, and the rest at the
  rate in force (D73).
- **Aging** pairs credits with the oldest debits (first in, first out) and reports the age of
  what is still unpaid in buckets of 30, 60, 90 and more than 90 days; voided documents and their
  reversals are left out of the pairing. The portfolio shows each customer's debt older than 90
  days and what is overdue (D37). Technicians open the portfolio on their own debt and can switch
  to everyone's. One technician's portfolio holds the debt of **their own notes** (D46): payments
  go to the note administration chose, then to interest, then to the oldest note, whoever sold it.
- Every technician can see any statement; only administration writes payments and charges.

## Legal collection (scope change 1, D74)

- **Legal case:** one open case per customer, with the overdue campaigns the legal department
  collects, the day it went to legal, file number, memorial date, lawyer, notes and a photo of the
  memorial. Status worked out from its agreements: in progress, with agreement, defaulted (agreement
  cancelled), settled.
- **Past interest:** the whole months since the due date plus the grace days, at the D38 rate on the
  capital owed at each month's end, charged at once per campaign with today's date. Each month is
  recorded as decided, so late interest (D38) never proposes it again. Another figure needs a reason;
  0 waives them.
- **Payment agreement:** capital and interest owed (everything charged up to today, without the
  payments from its day on), the interest agreed, installments of capital or of interest. One
  standing agreement per case; cancelling it keeps it in the case's history.
- **Interest of the agreement:** the interest owed plus the D38 rate charged ahead each month from
  the agreement's month to the month of its last capital installment, on the capital the schedule has
  pending when each month begins. Another figure needs a reason. The difference from the interest
  owed is an interest charge or an interest discount on the agreement's day; each month is stored
  with its share.
- **While it stands:** payments to the oldest debt fill the case campaigns' capital first, then
  their interest, then other campaigns. Months from the agreement to the month of its last capital
  installment, and before the first whole month after a cancellation, earn no more interest; after
  that month, late interest runs again on the capital still owed.
- **Installments:** what was paid since the agreement fills them by kind, in date order: pending,
  partial, paid, or overdue once their date passed.
- **Cancelling:** what was paid stays; the share charged ahead for the months from the next whole
  month on is taken off with an interest discount, and late interest runs from that month.

## Inventory (M8)

- **Warehouses (D50):** the large ones are Cuatro Cañadas (zona este) and San Pedro (zona norte);
  San Pablo and Chiquitos are small, with a keeper who is the only one taking product; Yapacaní will
  get its own. Product moves between them often (meeting of 7 November 2026). Administration creates
  them in Inventario → Almacenes, each with an optional zone and keeper (a keeper or a technician),
  and deactivates them instead of deleting them.
- **Lots (D51):** a presentation's code and, when known, its expiry; "S/L" holds stock whose lot
  nobody knows. Codes are compared without case, spaces, hyphens, dots or slashes. Administration
  corrects a wrong expiry with a reason, in every warehouse at once (D71).
- **Stock movements** (the kardex) are append-only: a warehouse or a technician (D44), lot, signed
  quantity, kind (`opening`, `purchase_receipt`, `delivery`, `return`, `transfer_out`,
  `transfer_in`, `withdrawal`, `withdrawal_return`, `count_adjustment`), source document, date,
  user and time. A void writes the opposite movements, dated the day of the void.
- **Stock balances** per warehouse × lot and per technician × lot are a projection updated in the
  same transaction as the movement, with a database check that the quantity is never negative.
  That check, not application code, is what stops two people from selling the same last can at
  once (D7).
- **"Inventario desde" (D51):** nothing moves stock before the day administration sets; notes dated
  before it never do.
- **Units (D52):** stock counts in the presentation's sale unit, as note lines do: containers, or
  liters or kilos when it is sold by measure.
- **Stock pages:** Inventario → Stock lists what each warehouse holds, lot by lot, with lots expired
  or expiring within 30, 60 or 90 days marked, and what each technician holds; each product opens
  its kardex in that warehouse, oldest to newest with the balance after each movement (shown newest
  first). Every role sees every warehouse (proposal, M1).
- **Warehouse transfer (D56):** the origin's keeper ships (`transfer_out`, product shows as in
  transit), the destination's keeper receives what arrived of each line (`transfer_in`); what didn't
  arrive stays as a difference with a note. In transit more than 3 days → flagged. Voided only while
  in transit, back into the origin.
- **Stock count (D53):** administration opens a count for a warehouse, one at a time; its keeper
  (or administration) enters each lot found without seeing the system quantity, and finishes it,
  which keeps what the system held right then. Administration approves the differences with a
  reason (movements dated the day of the count: `opening` on the warehouse's first approved count,
  `count_adjustment` after), sends it back to be counted again, or cancels it. A lot held but not
  counted is a shortage. After the first count, a count can be partial: it covers only the products
  chosen when opening it, and the rest of the warehouse stays as it is.
- **Withdrawal (D44, D55):** whoever takes product out of a warehouse records it (a technician their
  own; keepers and administration for anyone); the stock moves at once to the technician, who holds
  it until delivery notes cover it (D54) or it comes back with a withdrawal return. The warehouse's
  keeper confirms each one afterwards; a mistake is voided with a reason. It can't be dated before
  the warehouse's opening count.
- **What a technician holds:** per lot, since the day its holding last rose from zero, with every
  withdrawal, note (number and customer) and return behind it (Stock → a technician's name).
- Every stock change comes from a document: note, purchase, transfer, withdrawal or approved
  adjustment.
- Agrosoil uses one paper "traspaso" form for both moves; in the system a **warehouse transfer**
  and a **campaign transfer** (M5) are different documents with different names.

## Purchasing (M9)

- **Supplier** and **purchase (D57):** date, receiving warehouse, lines (presentation, lot as printed,
  expiry, quantity, USD price), exchange rate, terms (`cash` / `credit`), optional invoice number.
  Saved confirmed, it creates `purchase_receipt` movements in the warehouse it names; voided with a
  reason while its stock is still there. Accounts payable are out of scope.
- **Minimum stock (D58):** optional, per warehouse and presentation, in the sale unit. Short when the
  warehouse's lots of the presentation add up to less; shown on Stock and in the home page's
  "Pendientes".

## Travel allowances (M10)

Modeled on Agrosoil's weekly expense spreadsheet (D30, D68). Amounts in bolivianos.

- **Expense report:** one per technician and week (Monday to Saturday; a Sunday's expense goes on
  the week ending that day), with position and zone of work copied from the user. States: `draft`
  → `submitted` (technician) → `approved` → `paid` (`travel.manage`), each with who and when. The
  technician edits, sends and deletes their draft; `travel.manage` corrects any report until it is
  paid, keeping its state (D68). Management returns a submitted or approved report to draft with a
  reason.
- **Expense:** date, category (`fuel`, `lodging`, `food`, `tolls`, `entertainment`,
  `vehicle_repairs`, `vehicle_accessories`, `other`), amount, invoice or receipt number, observation,
  optional receipt photo. Fuel records the odometer, required on the week's first and last load
  before the report is sent; entertainment says what it was for and
  "other" what it was. Maintenance and accessories name a vehicle and say who paid: the technician
  or the company; everything else is the technician's.
- **Result:** subtotal of what the technician paid minus the **cash advanced** = amount reimbursed
  (positive) or returned (negative). What the company paid shows apart and is never reimbursed.
- **Monthly limit** per technician (Bs 4,800 by default): the expenses dated in the month from
  reports already sent, without what the company paid, against the limit. A draft counts on its
  own page only.
- **Vehicle:** plate or name and person in charge; deactivated, never deleted. Its maintenance and
  accessories add up per month, whoever paid them.
- **Vehicle cost:** maintenance or accessories Agrosoil paid outside any report, recorded by
  administration with its invoice; always the company's, never part of an allowance. Listed with the
  vehicle costs of reports already sent.
- Documents: the weekly report as a PDF to sign, report 14 (per technician and category, by week
  or month; by week for one technician it is the monthly summary per category and week) and report
  15, the monthly cost per vehicle.

## Reports (M11)

Read models only: a report's use case reads the ledger and the documents and never writes. Each
returns its figures, and the screen, Excel and PDF draw the same table from them (D62). Whoever
lacks `reports.all` sees only their own figures. Report 1, the technician's summary, splits sales
and collections by whose notes they are, as the portfolio does (D46, D63); so do receivables,
customer status, income and the zone and technician comparison (reports 2, 3, 4 and 6). Sales by
product, returns and transfers, and bonuses and samples (5, 7 and 8) read the confirmed notes' lines
and belong to the note's technician. A customer's zone in a report is their zone today (D64).
Inventory reports (9 to 12) read the stock pages' queries, the kardex and approved counts, for
whoever sees the stock; purchases (13) need `purchases.manage`. Stock per warehouse includes what
travels and what each technician holds; count differences leave out each warehouse's opening count;
a product's cost is compared as the average of what was paid, by supplier and period (D65). Travel
allowances (14) and vehicle costs (15) read only expense reports already sent (D68); report 15 also
adds the vehicle costs recorded apart.

## Notifications (M11)

What waits for each person shows on Inicio's "Pendientes" (D58); whoever records payments also
finds there the customers with overdue debt (D37). Once a day from 7:00 Bolivia time the server
emails the same to each active user with a real address who has something waiting (D66): a keeper
gets the warehouses they keep (lots expired or expiring within 30 days, presentations below their
minimum, transfers on their way there); administration gets warehouses nobody keeps, transfers
more than 3 days in transit anywhere else, and the customers past due. Each daily email is written
down before it goes, one per person and day, so a restart or a second server never sends it twice;
one the mail server refuses stays recorded with its error and isn't retried that day. Without an
SMTP account nothing is sent and nothing fails.

## Files and photos

A photo belongs to one document by kind: the signed paper copy of a confirmed delivery note (M5),
the proof of a payment (M6), and the front and the optional back of the invoice of a travel expense
or a vehicle cost (M10, D68). A document has at most one of each kind; a new one replaces the old. Photos are reduced in the browser to a JPEG of at
most 1,600 px and kept in the database (`stored_files`), so backups carry them. The document's own
address serves its photo to whoever may see the document, and the change log records who added or
removed it (D67). A voided document keeps its photo but takes no new one.

## Storage conventions

| Kind of value             | Postgres type                 | TypeScript                            |
| ------------------------- | ----------------------------- | ------------------------------------- |
| Money (USD or BOB)        | `numeric(14,2)`               | `Money` (integer cents)               |
| Quantity                  | `numeric(12,3)`               | `Quantity` (integer thousandths)      |
| Exchange rate             | `numeric(10,4)`               | `ExchangeRate`                        |
| Business date             | `date`                        | ISO string `YYYY-MM-DD`, Bolivia time |
| Moment something happened | `timestamptz`                 | `Date`                                |
| Identifier                | `uuid`                        | `string`                              |
| Human document number     | `integer` with a unique index | `number`                              |

Column names are `snake_case` in the database and `camelCase` in TypeScript (Drizzle maps them).

## Migration (M12)

**Going live (D29, D43).** Agrosoil's administration fills its full sales spreadsheets in the
current format and imports and converts them itself; that is the main way in. Customers and
products come through imports with a preview. For debt without a sheet, administration enters an
opening balance per customer and campaign, historical notes only for product still on consignment,
and historical payments with their printed receipt numbers.

**Import (built in week 1).** An administrator uploads a technician's workbook on the import page.
Each sheet with a sales table becomes an _import batch_ (D17):

- The sales table, the returns table ("DEVOLUCIONES") and the per-customer summary (Entrega,
  Pago, Dev., Deuda) are found by their header text, so other technicians' sheets with shifted
  columns read the same way.
- Prices keep up to 4 decimals, and a line takes the sheet's own total when it has one, so a note
  adds up to what Excel shows (D60); a total more than a cent from quantity × price is flagged.
- Payments come from the summary's "Pago" column and have no date. Summary names are matched to
  the sales lines even when shortened ("ANDRES KAORU" → "Andres Kaoru Matsudo").
- Findings for administration: sales with no exchange rate (normal for customers whose rate is
  agreed at payment, D35), zero prices, a "Total" formula that leaves
  rows out, a note number reused on different dates, customers missing from the summary, summary
  totals that differ from the lines, rounded or unreadable values.
- The account-statement preview reads these batches and renders with the same components the
  ledger-based statement (M7) will use.
- After a sheet is passed, "Conciliación con la planilla" compares each customer's debt with the
  sheet's; a customer's payments and returns from the sheet are corrected there, one by one (D60).

**Conversion (weeks 2–3), on the "Pasar al sistema" page of each sheet, in three steps:**

1. Customers are registered (with the technician the sheet's name suggests).
2. Products and presentations are created once administration chooses their line and how they
   are charged.
3. Sales and payments (D22): each sale (customer + written number + date) becomes a confirmed
   delivery note marked imported, keeping the sheet's number apart from the system's numbering;
   the returns table (or the summary's "Dev.") and the summary's payments become ledger entries
   of the import batch, dated on a cut-off date chosen by administration because the sheet
   doesn't date them: the day the sheet was last updated (D43). A sale with a blank rate stays
   without one (D35). Everything goes to the campaign chosen for the sheet, and each note takes its
   customer's technician. While a customer or product of the sheet is missing, the sales can't be
   passed (D43; until then such rows were skipped and listed, never guessed). Imported notes post
   ledger entries but **no** stock movements, and can later take returns and transfers.

- Converting sales is undone by voiding the imported notes and reversing the batch's entries;
  only then can the sheet be imported again.
- The reconciliation compares, per customer, the debt the sheet computes (lines recomputed,
  payments and returns from the summary) with what the conversion recorded; since no row is left
  out (D43), a difference comes from what changed afterwards. With the real `ventas.xlsx`, the 15
  customers match exactly
  (US$ 31.932,00). The sheet's own "Total" formula leaves out its last two rows (US$ 1.920), which
  the review page reports as a finding.
- When a campaign's detail can't be reconstructed, the customer gets one `opening_balance` entry
  for it instead (not built yet; no sheet has needed it).
- Stock starts from a physical count per warehouse and lot (`opening` movements), not from the
  spreadsheets.
