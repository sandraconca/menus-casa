-- Comprobaciones de 0018. No muestra datos privados.
select 'tablas' as check,
  to_regclass('public.purchase_lists') is not null
  and to_regclass('public.purchase_list_items') is not null
  and to_regclass('public.purchase_favorites') is not null as ok;

select 'rls activo' as check, relrowsecurity
from pg_class
where oid in ('public.purchase_lists'::regclass, 'public.purchase_list_items'::regclass, 'public.purchase_favorites'::regclass)
order by oid;

select 'una lista activa' as check, exists (
  select 1 from pg_indexes
  where schemaname = 'public' and tablename = 'purchase_lists' and indexname = 'purchase_lists_one_active'
) as ok;

select 'función de cierre' as check,
  has_function_privilege('authenticated', 'public.finish_purchase_list(uuid,uuid[])', 'execute') as ok;
