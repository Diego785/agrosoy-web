-- One-off data correction on staging, 17 December 2026 (before production's copy is taken).
-- Santa Rosa's opening count recorded 80 units of 4-Energy 250 ml (code 026), lot 20230901, from a
-- report of 8 December; 40 of them had been sold on 10 December with notes older than the opening,
-- which don't move stock. Administration recorded a withdrawal of those 40 to bring the stock down,
-- then voided it. The opening becomes 40 and the voided withdrawal goes, with its movements and
-- change-log rows; nothing else changes. It stops if the data isn't exactly that.
--
-- Dry run, then the real one (inside staging's folder):
--   docker compose exec -T db psql -U agrosoy -d agrosoy -v dry_run=1 < fix-santa-rosa-opening.sql
--   docker compose exec -T db psql -U agrosoy -d agrosoy < fix-santa-rosa-opening.sql

\set ON_ERROR_STOP on
\pset pager off
begin;

create temp table target on commit drop as
select w.id as warehouse_id, l.id as lot_id
from warehouses w, lots l join presentations p on p.id = l.presentation_id
where w.comparison_name = 'santa rosa' and p.code = '026' and l.code = '20230901';

create temp table opening on commit drop as
select c.id as count_id, cl.id as line_id, m.id as movement_id
from stock_counts c
join target t on t.warehouse_id = c.warehouse_id
join stock_count_lines cl on cl.count_id = c.id and cl.lot_id = t.lot_id
join stock_movements m on m.source_type = 'stock_count' and m.source_id = c.id
  and m.lot_id = t.lot_id and m.warehouse_id = t.warehouse_id
where c.is_opening and c.status = 'approved'
  and cl.counted_quantity = 80 and m.kind = 'opening' and m.quantity = 80;

create temp table withdrawal on commit drop as
select d.id
from withdrawals d join target t on t.warehouse_id = d.warehouse_id
where d.status = 'voided' and d.direction = 'out' and d.withdrawal_date = '2026-12-10'
  and (select count(*) from withdrawal_lines x where x.withdrawal_id = d.id) = 1
  and exists (select 1 from withdrawal_lines x where x.withdrawal_id = d.id and x.lot_id = t.lot_id and x.quantity = 40);

create temp table withdrawal_movements on commit drop as
select m.id, m.warehouse_id, m.technician_id, m.lot_id, m.quantity
from stock_movements m where m.source_type = 'withdrawal' and m.source_id in (select id from withdrawal);

do $$
begin
  if (select count(*) from target) <> 1 then
    raise exception 'Santa Rosa or the 4-Energy lot 20230901 is not there exactly once';
  end if;
  if (select count(*) from opening) <> 1 then
    raise exception 'The opening count with 80 units of that lot is not there exactly once';
  end if;
  if (select count(*) from withdrawal) <> 1 then
    raise exception 'The voided withdrawal of 40 dated 10/12 is not there exactly once';
  end if;
  if (select count(*) from withdrawal_movements) <> 4
     or exists (select 1 from withdrawal_movements group by warehouse_id, technician_id, lot_id having sum(quantity) <> 0) then
    raise exception 'The withdrawal''s movements are not two that cancel each other out';
  end if;
  if (select quantity from warehouse_stock s join target t using (warehouse_id, lot_id)) < 40 then
    raise exception 'Santa Rosa holds less than 40 of that lot';
  end if;
end $$;

\echo 'Before (Santa Rosa, 4-Energy lot 20230901):'
select s.quantity as stock, (select sum(m.quantity) from stock_movements m where m.warehouse_id = t.warehouse_id and m.lot_id = t.lot_id) as kardex
from warehouse_stock s join target t using (warehouse_id, lot_id);

alter table stock_movements disable trigger stock_movements_append_only;
update stock_movements set quantity = 40 where id = (select movement_id from opening);
delete from stock_movements where id in (select id from withdrawal_movements);
alter table stock_movements enable trigger stock_movements_append_only;

update stock_count_lines set counted_quantity = 40 where id = (select line_id from opening);
update warehouse_stock s set quantity = s.quantity - 40 from target t
  where s.warehouse_id = t.warehouse_id and s.lot_id = t.lot_id;
delete from withdrawals where id in (select id from withdrawal);  -- its line goes with it
delete from stored_files where owner_id in (select id from withdrawal);
delete from audit_log where entity_id in (select id::text from withdrawal);

do $$
begin
  if exists (
    select 1 from warehouse_stock s
    where s.quantity <> coalesce((select sum(m.quantity) from stock_movements m
                                  where m.warehouse_id = s.warehouse_id and m.lot_id = s.lot_id), 0)
  ) or exists (
    select 1 from technician_stock s
    where s.quantity <> coalesce((select sum(m.quantity) from stock_movements m
                                  where m.technician_id = s.technician_id and m.lot_id = s.lot_id), 0)
  ) then
    raise exception 'Some stock no longer matches its kardex';
  end if;
end $$;

\echo 'After:'
select s.quantity as stock, (select sum(m.quantity) from stock_movements m where m.warehouse_id = t.warehouse_id and m.lot_id = t.lot_id) as kardex
from warehouse_stock s join target t using (warehouse_id, lot_id);

\if :{?dry_run}
rollback;
\echo 'Dry run: nothing was changed.'
\else
commit;
\echo 'Correction committed.'
\endif
