-- One-off clean-up of production right after its copy of staging is restored, before it opens
-- (README.md, switch day; D14 amended on 15 December 2026). Removes what demos and tests left:
--   * the 276 notes voided when three sheet conversions were undone (no paper numbers), with the
--     payments and returns those conversions had posted;
--   * the developer's and David's test notes (1, 1000, return 2000, the 12497 voided as "testing",
--     two drafts), receipts 1 and 2, the two voided test interest charges and the count cancelled
--     on 11 December;
--   * their ledger entries and reversals, payment allocations, photos and change-log rows, and
--     every session.
-- Voided documents net to zero with their reversals. The only balance that moves is the customer of
-- notes 1000 and 2000 (a test delivery and a test return, US$ 850 in the customer's favour), and the
-- script stops if anything else would. Stock isn't touched.
--
-- Dry run, then the real one (inside production's folder):
--   docker compose exec -T db psql -U agrosoy -d agrosoy -v dry_run=1 < cleanup-demo-data.sql
--   docker compose exec -T db psql -U agrosoy -d agrosoy < cleanup-demo-data.sql

\set ON_ERROR_STOP on
\pset pager off
begin;

create temp table purge_notes (id uuid primary key) on commit drop;
insert into purge_notes values
  ('30b2e139-d762-40eb-b285-d3d261375b5e'),  -- 1, test delivery
  ('91e53ecf-7bbf-4694-88e6-1c982907042e'),  -- 1000, test delivery
  ('afc3700f-d98d-4e20-b6e3-43489a836dcd'),  -- 2000, test return
  ('ce40a2d7-f14d-4f7a-939e-25e17a593338'),  -- 12497 voided "testing"
  ('3fa441ce-4a0f-410b-b0ee-5e1a98760820'),  -- draft
  ('85398639-c37d-4d4d-bef8-37a5fa02201f');  -- draft

create temp table purge_batches (id uuid primary key) on commit drop;
insert into purge_batches values
  ('3bbf3046-4420-419d-9abd-2bf6437bc7b2'),
  ('5e6e9d7d-7376-492c-83d6-8aef22c1e23c'),
  ('961505fb-b2c9-4ce4-b6e5-27f9e1329ae7');

do $$
begin
  if (select count(*) from delivery_notes d join purge_notes p using (id)) <> 6 then
    raise exception 'The six test notes are not all there';
  end if;
  if exists (select 1 from import_batches b join purge_batches p using (id)) then
    raise exception 'A batch to clean up still exists: it was not undone';
  end if;
  if exists (select 1 from delivery_notes d join purge_batches p on p.id = d.import_batch_id where d.status <> 'voided') then
    raise exception 'An undone conversion left a note that is not voided';
  end if;
end $$;

create temp table test_notes on commit drop as select id from purge_notes;
insert into purge_notes select d.id from delivery_notes d join purge_batches p on p.id = d.import_batch_id;

create temp table purge_payments (id uuid primary key) on commit drop;
insert into purge_payments values
  ('0303b834-25e7-4be7-bcbf-76ac8ad67e45'),  -- receipt 1, voided
  ('a8626a2e-2dd5-4c8b-acaf-9f274bd21331');  -- receipt 2

create temp table purge_charges (id uuid primary key) on commit drop;
insert into purge_charges values
  ('3d75a6b8-812e-4d95-b204-38b2591e2dbf'),
  ('c151ba44-0f15-4875-9f79-e8af43fc519f');

create temp table purge_counts (id uuid primary key) on commit drop;
insert into purge_counts values ('0e158676-2157-4841-bc27-0e7055a7779f');

create temp table purge_ids on commit drop as
  select id from purge_notes union all select id from purge_payments
  union all select id from purge_charges union all select id from purge_counts;

create temp table purge_entries on commit drop as
  select l.id, l.customer_id, l.campaign_id, l.amount from ledger_entries l
  where l.source_id in (select id from purge_ids)
     or (l.source_type = 'import_batch' and l.source_id in (select id from purge_batches));

do $$
declare
  found_notes int := (select count(*) from purge_notes);
begin
  if found_notes <> 282 then
    raise exception 'Expected 282 notes to remove, found %', found_notes;
  end if;
  if (select count(*) from payments where id in (select id from purge_payments)) <> 2
     or (select count(*) from charges where id in (select id from purge_charges)) <> 2
     or (select count(*) from stock_counts where id in (select id from purge_counts) and status = 'cancelled') <> 1 then
    raise exception 'A test receipt, charge or count is missing or changed';
  end if;
  -- Nothing real may lean on what goes.
  if exists (select 1 from payment_allocations a
             where a.payment_id in (select id from purge_payments)
               and a.note_id is not null and a.note_id not in (select id from purge_notes)) then
    raise exception 'A test payment is allocated to a real note';
  end if;
  if exists (select 1 from payment_allocations a
             where a.payment_id not in (select id from purge_payments) and a.note_id in (select id from test_notes)) then
    raise exception 'A real payment is allocated to a test note';
  end if;
  if exists (select 1 from payments where settles_note_id in (select id from purge_notes)
             and id not in (select id from purge_payments)) then
    raise exception 'A real payment settles a note to remove';
  end if;
  if exists (select 1 from delivery_note_lines l join delivery_note_lines o on o.id = l.original_line_id
             where o.note_id in (select id from purge_notes) and l.note_id not in (select id from purge_notes)) then
    raise exception 'A real return points at a line of a note to remove';
  end if;
  if exists (select 1 from ledger_entries l join purge_entries p on p.id = l.reverses_entry_id
             where l.id not in (select id from purge_entries)) then
    raise exception 'A reversal that stays points at an entry to remove';
  end if;
  if exists (select 1 from late_interest_decisions where charge_id in (select id from purge_charges)) then
    raise exception 'A late-interest decision points at a test charge';
  end if;
  if exists (select 1 from stock_movements where source_id in (select id from purge_ids)) then
    raise exception 'A document to remove moved stock';
  end if;
  -- Only the customer of notes 1000 and 2000 may see a balance move.
  if exists (select 1 from purge_entries group by customer_id, campaign_id
             having sum(amount) <> 0 and customer_id <> 'dad0304b-26e3-4ef3-892f-87069e4ed1e5') then
    raise exception 'Removing these documents would move a real balance';
  end if;
end $$;

\echo 'Balances that move (customer, campaign, US$ removed):'
select customer_id, campaign_id, sum(amount) as removed
from purge_entries group by 1, 2 having sum(amount) <> 0;

create temp table balances_before on commit drop as
  select customer_id, campaign_id, sum(amount) as balance from ledger_entries group by 1, 2;
create temp table stock_before on commit drop as
  select warehouse_id, technician_id, lot_id, sum(quantity) as quantity from stock_movements group by 1, 2, 3;

alter table ledger_entries disable trigger ledger_entries_append_only;
delete from ledger_entries where id in (select id from purge_entries);
alter table ledger_entries enable trigger ledger_entries_append_only;

delete from payment_allocations where payment_id in (select id from purge_payments);
-- A real payment allocated to a note an undone conversion voided keeps its campaign and amount; only
-- the link to that note goes (receipt 6 on staging's copy of 15 December).
\echo 'Real payments that lose the link to a voided imported note:'
update payment_allocations set note_id = null where note_id in (select id from purge_notes);
delete from payments where id in (select id from purge_payments);
delete from charges where id in (select id from purge_charges);
delete from delivery_notes where id in (select id from purge_notes);  -- lines go with them
delete from stock_count_lines where count_id in (select id from purge_counts);
delete from stock_counts where id in (select id from purge_counts);
delete from stored_files where owner_id in (select id from purge_ids);
delete from audit_log a
  where a.entity_id in (select id::text from purge_ids)
     or exists (select 1 from purge_ids p where a.payload::text like '%' || p.id::text || '%');
delete from sessions;

do $$
begin
  if exists (
    select 1
    from balances_before b
    full join (select customer_id, campaign_id, sum(amount) as balance from ledger_entries group by 1, 2) a
      using (customer_id, campaign_id)
    left join (select customer_id, campaign_id, sum(amount) as removed from purge_entries group by 1, 2) r
      using (customer_id, campaign_id)
    where coalesce(a.balance, 0) <> coalesce(b.balance, 0) - coalesce(r.removed, 0)
  ) then
    raise exception 'A balance changed by more than what was removed';
  end if;
  if exists (
    select 1 from stock_before b
    full join (select warehouse_id, technician_id, lot_id, sum(quantity) as quantity from stock_movements group by 1, 2, 3) a
      on a.warehouse_id is not distinct from b.warehouse_id
     and a.technician_id is not distinct from b.technician_id
     and a.lot_id = b.lot_id
    where a.quantity is distinct from b.quantity
  ) then
    raise exception 'Stock changed';
  end if;
end $$;

\echo 'Left after the clean-up:'
select
  (select count(*) from delivery_notes) as notes,
  (select count(*) from delivery_notes where status = 'voided') as voided_notes,
  (select count(*) from payments) as payments,
  (select count(*) from charges) as charges,
  (select count(*) from stock_counts) as counts,
  (select count(*) from ledger_entries) as ledger_entries;

\if :{?dry_run}
rollback;
\echo 'Dry run: nothing was changed.'
\else
commit;
\echo 'Clean-up committed.'
\endif
