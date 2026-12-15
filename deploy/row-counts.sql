-- Rows per table, to compare two copies of the database (deploy/README.md, step S5):
--   docker compose exec -T db psql -U agrosoy -d agrosoy -At < row-counts.sql > ~/rows-<environment>.txt
-- then `diff` the two files: no output means both hold the same rows.
select table_schema || '.' || table_name || ' ' ||
       (xpath('/row/c/text()',
              query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')
       ))[1]::text
from information_schema.tables
where table_type = 'BASE TABLE' and table_schema in ('public', 'drizzle')
order by table_schema, table_name;
