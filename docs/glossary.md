# Glossary

Agrosoil staff speak Spanish; the code speaks English. Use these names in code, database
tables and docs, and the Spanish column in the user interface.

## People and roles

| Spanish (UI)                      | English (code)     | Notes                                                                                                |
| --------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| Administrador / Administración    | `admin`            | Liz: accounting and administration. Sees and approves everything; the only one who records payments. |
| Gerente                           | `manager`          | Full read access and approvals.                                                                      |
| Técnico de venta                  | `sales_technician` | 10 people in 2 zones (Norte and Este). Owns a customer portfolio.                                    |
| Encargado de almacén / almacenero | `warehouse_keeper` | Answers for their warehouse's stock; often also sells.                                               |
| Usuario                           | `user`             | One per person; nobody shares a login.                                                               |
| Cargo                             | `user.position`    | Printed on documents, e.g. "Ejecutivo de ventas" (D26).                                              |
| Zona de trabajo                   | `user.work_zone`   | One of the zones; heads a technician's expense reports (D30).                                        |

## Sales and customers

| Spanish (UI)                    | English (code)                              | Notes                                                                                                                                                       |
| ------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cliente                         | `customer`                                  | Farmer or company that receives product.                                                                                                                    |
| Código de cliente               | `customer.code`                             | Assigned automatically by the system.                                                                                                                       |
| Cartera                         | `portfolio`                                 | Customers assigned to a sales technician.                                                                                                                   |
| Zona                            | `zone`                                      | Sales area: Agrosoil has two, Norte and Este (7 Nov 2026). Configurable.                                                                                    |
| Localidad                       | `customer.locality`                         | The technician's own area within the zone, as information about the customer.                                                                               |
| Propiedad / hacienda ("Hac.")   | `property`                                  | A farm of the customer; a delivery may name one.                                                                                                            |
| Persona autorizada (que recibe) | `authorized_receiver`                       | Name, CI and position or kinship; legal proof of receipt.                                                                                                   |
| Persona que entrega             | `handed_over_by`                            | Name, position and CI of who hands the product over (D26).                                                                                                  |
| Transportista                   | `carrier`                                   | Company, vehicle and CI of the driver, printed on the note (D26).                                                                                           |
| Campaña (verano / invierno)     | `campaign` (`summer` / `winter`)            | Selling season with its own prices and a due date for its debt (D37).                                                                                       |
| Vencimiento                     | `campaign.due_on`                           | When the campaign's debt is due: 30 Nov for winter, 31 May for summer by default (D37).                                                                     |
| Prórroga                        | `due_date_extension`                        | A later due date for one customer and campaign, with a reason (D37).                                                                                        |
| Deuda vencida                   | `overdue_balance`                           | What is still owed in a campaign past its due date or extension (D37).                                                                                      |
| Boleta                          | `delivery_note`                             | The key document. Three types below, on one paper form and one number sequence.                                                                             |
| Boleta de entrega               | `delivery_note` of type `delivery`          | Product leaves a warehouse to a customer.                                                                                                                   |
| Boleta de devolución            | `delivery_note` of type `return`            | Product comes back, against lines of earlier deliveries and at their price (D25).                                                                           |
| Boleta de traspaso              | `delivery_note` of type `campaign_transfer` | Unsettled consigned product moves to the next campaign at the new price. **Not** a warehouse transfer, although Agrosoil uses the same paper form for both. |
| Talonario                       | `paper_pad`                                 | Printed, numbered pad still used in the field; its numbers are typed in as printed (D28).                                                                   |
| Boleta antigua                  | `historical_note`                           | A paper note from before the cut-off date, typed in; it never moves stock (D29).                                                                            |
| Copia firmada                   | `signed_copy` (stored file)                 | Photo of the paper note signed by whoever received, kept with the confirmed note (M5, D67).                                                                 |
| Saldo inicial                   | `opening_balance`                           | Debt carried in per customer and campaign at go-live (D29).                                                                                                 |
| Fecha de corte                  | `cutoff_date`                               | The day the system starts; earlier notes don't move stock (D29).                                                                                            |
| Contado / crédito               | `payment_terms`: `cash` / `credit`          | Cash notes record the payment in the same step.                                                                                                             |
| Consignación                    | `consignment`                               | Product delivered that the customer may still return or carry over.                                                                                         |
| Bonificación / muestra          | `free_of_charge` line (`bonus` / `sample`)  | Takes stock, creates no debt. A gift for a large purchase, or for trials.                                                                                   |
| Valor comercial                 | `commercial_value`                          | What a free line would have cost; shown, never charged (D41).                                                                                               |
| Precio de referencia            | `reference_price`                           | Per campaign, zone and presentation; the technician records the negotiated price.                                                                           |
| Número de factura (SIN)         | `tax_invoice_number`                        | Reference only; invoices are issued outside this system. Can be added after confirming (D40).                                                               |
| Datos de la empresa             | `company_profile`                           | Name, logo and contacts printed on every document: Agrosoil Bolivia (D26).                                                                                  |

## Collections

| Spanish (UI)              | English (code)                                                                                | Notes                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Cobranza / pago           | `payment`                                                                                     | Money (or goods) received from a customer.                                                                  |
| Medio de pago             | `payment_method`: `cash`, `transfer`, `qr`, `in_kind`                                         | No cards.                                                                                                   |
| Pago en especie           | `in_kind` payment                                                                             | Soy, machinery or products, at an agreed value.                                                             |
| Tipo de cambio            | `exchange_rate`                                                                               | Bolivianos per US dollar, stored on every operation.                                                        |
| Tipo de cambio vigente    | `rate_in_force`                                                                               | The last rate recorded, used until replaced (D36).                                                          |
| Seguir el oficial         | `follow_official_rate`                                                                        | The official rate becomes the rate in force each day (D42).                                                 |
| Acuerdo de tipo de cambio | `exchange_rate_agreement`: `fixed` / `daily`                                                  | Per customer.                                                                                               |
| Cargo adicional           | `charge`                                                                                      | Added by administration with a concept and a reason (D24).                                                  |
| Concepto del cargo        | `charge_concept`: `interest`, `price_adjustment`, `notarized_contract`, `legal_fees`, `other` | Codes 079, 080 and 081 of Agrosoil's list; legal fees added on 7 Nov 2026.                                  |
| Interés por mora          | `interest` charge (D38)                                                                       | 3 % of the capital owed each month after the due date; proposed monthly, confirmed by administration.       |
| Descuento                 | `interest_discount` / `capital_discount` charge (D49)                                         | On the interest or the capital owed, in US$ or as a percent; only lowers the debt, never past what is owed. |
| Alias (de un cliente)     | `customer_alias` (D47)                                                                        | Another way a sheet writes the customer's name; imports find the customer by it.                            |
| Condición habitual        | `usual_payment_terms` (D48)                                                                   | Cash or credit, as the customer usually buys; suggested on new notes.                                       |
| Capital                   | `capital` (D45)                                                                               | What the customer owes apart from interest; payments cover interest first.                                  |
| Descartar (un interés)    | `waive` an interest proposal (D38)                                                            | Not charged and never proposed again; it can still be charged by hand.                                      |
| Recibo                    | `payment_receipt`                                                                             | PDF given for a payment, like the paper receipt (D26).                                                      |
| Comprobante               | `payment_proof` (stored file)                                                                 | Photo of the transfer, deposit slip or check behind a payment (M6, D67).                                    |
| Total / a cuenta / saldo  | `balance_before` / payment amount / `balance_after`                                           | Kept as they were when the receipt was issued (D27).                                                        |
| Estado de cuenta          | `account_statement`                                                                           | Debt per customer, total and per campaign.                                                                  |
| Deuda / saldo             | `balance`                                                                                     | Sum of the customer's ledger entries.                                                                       |
| Cancelado / debe          | `settled` / `owing`                                                                           | Status shown in the statement.                                                                              |
| Antigüedad de la deuda    | `debt_aging`                                                                                  | Age of unpaid deliveries.                                                                                   |
| Ventas netas              | `netSales`                                                                                    | Deliveries minus returns (D63).                                                                             |
| Cobrado / % cobrado       | `collected` / `collectedPerMille`                                                             | Payments that settled a technician's notes, and their share of net sales (D63).                             |
| Reporte                   | `report` (module `reporting`)                                                                 | One of the proposal's 14, on screen, in Excel and in PDF (D62).                                             |
| Resumen del técnico       | `technician-summary`                                                                          | Report 1: the base of the commission (D63).                                                                 |
| Cuentas por cobrar        | `receivables`                                                                                 | Report 2: balances still to collect, aged, with the overdue part (D64).                                     |
| Ingresos                  | `income`                                                                                      | Report 4: payments by period and method, in US$ and Bs (D64).                                               |
| Período (día/semana/mes)  | `period` (`day` / `week` / `month`)                                                           | How income is added up; a week runs Monday to Sunday (D64).                                                 |

## Inventory and purchasing

| Spanish (UI)             | English (code)                                    | Notes                                                                              |
| ------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Almacén                  | `warehouse`                                       | Cuatro Cañadas (este) and San Pedro (norte), San Pablo, Chiquitos; Yapacaní later. |
| Retiro de almacén        | `warehouse_withdrawal`                            | Product taken out by a technician, confirmed by the keeper (D44).                  |
| En poder del técnico     | `held_by_technician`                              | Withdrawn product not yet covered by a note or brought back (D44).                 |
| Producto                 | `product`                                         | Has a name and a line; groups its presentations.                                   |
| Código de producto       | `presentation.code`                               | Agrosoil's code, one per container: "001" Fulvin 40-22 20 L (D23).                 |
| Línea                    | `product_line`                                    | A list administration keeps (D70); its mark decides "ventas sin agroquímicos".     |
| Presentación             | `presentation`                                    | Container with content and unit, e.g. 20 L can, 50-unit bag.                       |
| Unidad de venta          | `sale_unit`: `per_unit_measure` / `per_container` | Price per liter or kilo, or per container (frasco, bolsa, sobre).                  |
| Lote / vencimiento       | `lot` / `expires_on`                              | Tracked per warehouse.                                                             |
| S/L (sin lote)           | `NO_LOT_CODE`                                     | The lot of stock whose code nobody knows (D51).                                    |
| Inventario desde         | `inventory.startsOn`                              | The day inventory starts; earlier notes never move stock (D51).                    |
| Sale de / Vuelve a       | `delivery_note.warehouse` / `from_technician`     | Where a note's product comes from, or a return goes back to (D54).                 |
| Kardex                   | `stock_movement`                                  | Every stock change, with document, user and date.                                  |
| Traspaso entre almacenes | `warehouse_transfer`                              | Two steps: shipped by origin, received by destination.                             |
| En tránsito              | `in_transit`                                      | Shipped but not yet received.                                                      |
| Conteo físico            | `stock_count`                                     | Blind count; differences become an approved adjustment.                            |
| Ajuste                   | `count_adjustment`                                | The only manual stock change: an approved count's difference (D53).                |
| Stock mínimo             | `stock_minimum`                                   | Optional, per warehouse and presentation; shown on Stock and Inicio (D58).         |
| Proveedor / compra       | `supplier` / `purchase`                           | A purchase receives stock into the warehouse it names (D57).                       |
| Pendientes               | `InventoryTasks` (home page)                      | What waits for each person: transfers, withdrawals, counts, lots, minimums (D58).  |
| Por vencer               | `expiring`                                        | Report 11: lots expired or expiring within 30, 60 or 90 days (D65).                |
| Faltante / sobrante      | short / over                                      | A counted lot below or above what the system held (report 12, D65).                |
| Costo promedio           | `average` (`UnitPrice.average`)                   | What was paid over the quantity bought, to four decimals (report 13, D65).         |
| Correo del día           | `daily` email (`sendDailyEmails`)                 | One a day from 7:00, only to whoever has something waiting (D66).                  |
| Correo de prueba         | `test` email (`sendTestEmail`)                    | Administration sends itself today's email to check the account (D66).              |

## Travel allowances

| Spanish (UI)                        | English (code)                                                                                         | Notes                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Informe de viáticos (semanal)       | `expense_report`                                                                                       | One per technician and week, Monday to Saturday (D30).                                                                                             |
| Gasto                               | `travel_expense`                                                                                       | Date, amount in Bs, invoice or receipt number, observation, photo.                                                                                 |
| Categoría                           | `fuel`, `lodging`, `food`, `tolls`, `entertainment`, `vehicle_repairs`, `vehicle_accessories`, `other` | Combustible, hospedaje, alimentación, tasa de rodaje/peaje, gastos de representación, mantenimiento y reparaciones, accesorios de vehículo, otros. |
| N° de factura o recibo              | `control_code`                                                                                         | Was "Código de control" until 17 Dec 2026.                                                                                                         |
| Kilometraje actual                  | `odometer`                                                                                             | With fuel; required on the week's first and last load.                                                                                             |
| Monto viáticos / Agrosoil           | `paid_by`: `technician` / `company`                                                                    | Who paid a vehicle cost.                                                                                                                           |
| Efectivo adelantado                 | `cash_advance`                                                                                         | Subtracted from the report's subtotal.                                                                                                             |
| Límite mensual                      | `monthly_limit`                                                                                        | Per technician, Bs 4,800 by default.                                                                                                               |
| Aprobado / revisado y cancelado     | `approved` / `paid`                                                                                    | The report's last two states.                                                                                                                      |
| Vehículo / encargado                | `vehicle` / `person_in_charge`                                                                         | Maintenance and accessories add up per vehicle and month.                                                                                          |
| Rendir viáticos / viáticos de todos | `travel.report` / `travel.manage`                                                                      | Fill in one's own reports / see, approve, return and pay everyone's (D68).                                                                         |
| Por aprobar / por pagar             | `submitted` / `approved`                                                                               | How the screens name the middle states.                                                                                                            |
| Devolver                            | `returnExpenseReport`                                                                                  | Management sends a report back to draft with what to correct.                                                                                      |
| Costo de vehículos                  | report 15 (`vehicle-costs`)                                                                            | Maintenance and accessories per vehicle and month (D68).                                                                                           |
| Gasto de vehículo                   | `vehicle_cost`                                                                                         | Maintenance or accessories Agrosoil paid outside any report (Viáticos → Gastos de vehículos).                                                      |

## Legal collection (scope change 1)

| Spanish (UI)                 | English (code)                            | Notes                                                                     |
| ---------------------------- | ----------------------------------------- | ------------------------------------------------------------------------- |
| Cobranza legal               | `legal-collection` module                 | Customers the legal department collects from (D74).                       |
| Abogado                      | `lawyer` role                             | Sees the cases and registers customers; doesn't record payments.          |
| Caso                         | `legal_case`                              | One open per customer, with its campaigns, rate and exchange rate.        |
| Pasa a legal el              | `opened_on`                               | The day the debt leaves its technician.                                   |
| En qué está                  | `stage`                                   | Where the matter stands, such as a spoken agreement.                      |
| Expediente                   | `file_number`                             | The court file's number.                                                  |
| Memorial                     | `filed_on`, `legal_memorial` photo        | The day it was filed and its photo, or the ruling's.                      |
| El interés corre desde       | `interest_from`                           | The day each campaign's interest starts.                                  |
| Interés corriendo            | `runningInterest`                         | By the day, not charged yet.                                              |
| Fijar interés                | `fixInterest`, `legal_interest`           | Charges it up to a day; never worked out again.                           |
| Cerrar / reanudar el interés | `interest_until`                          | The day it stops running.                                                 |
| Acuerdo de pago              | `payment_agreement`                       | Capital first, interest agreed, installments.                             |
| Interés a la fecha           | `interest_owed_usd`                       | Interest owed when the agreement is signed.                               |
| Interés del acuerdo          | `agreement_interest_periods`, `projected` | Days charged ahead up to the last capital installment.                    |
| Cuota                        | `installment` (`capital` / `interest`)    | Pendiente, pago parcial, pagada, vencida.                                 |
| En proceso / con acuerdo     | `in_progress` / `agreement`               | A case's status without and with a standing agreement.                    |
| Acuerdo incumplido / cerrado | `defaulted` / `settled`                   | Agreement cancelled / installments paid or case closed with nothing owed. |
| Plan de pagos                | payment plan PDF                          | The agreement's installments, to sign.                                    |
| Cobranza legal (reporte)     | report 16 (`legal-collection`)            | Cases by status with what each owes and the installments overdue.         |
| Cobrado en cobranza legal    | report 17 (`legal-collected`)             | Capital recovered and interest paid, apart.                               |

## Still to confirm with Agrosoil

| Term             | Where it appears                              | Question                                                                                                                         |
| ---------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| MP, SV, Agrosoil | "Observación" column of the sales spreadsheet | What do MP and SV mean? SV rows have price 0 (free of charge?). Agrosoil is the company itself; what does it mark on a sale row? |

Answered on 28 Oct 2026: the three note types share one paper form and number sequence (D19); they
charge interest, as a concept with its own code (D24).

Answered on 7 Nov 2026: what a customer didn't use of a consignment either comes back (a return) or
moves to the next campaign at the new price (a campaign transfer); interest is 3 % for everyone
(D38); the two zones are Norte and Este.
