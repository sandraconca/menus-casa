-- Comprobaciones de 0017. No imprime tokens ni datos privados.
select 'tablas' as check, to_regclass('public.mercadona_sessions') is not null
  and to_regclass('public.mercadona_operations') is not null as ok;

select 'rls activo' as check, relrowsecurity
from pg_class
where oid in ('public.mercadona_sessions'::regclass, 'public.mercadona_operations'::regclass)
order by oid;

select 'sin permisos authenticated' as check,
  not has_table_privilege('authenticated', 'public.mercadona_sessions', 'select')
  and not has_table_privilege('authenticated', 'public.mercadona_operations', 'select')
  and not has_table_privilege('anon', 'public.mercadona_sessions', 'select')
  and not has_table_privilege('anon', 'public.mercadona_operations', 'select') as ok;

select 'índice pendiente único' as check, exists (
  select 1 from pg_indexes
  where schemaname = 'public'
    and tablename = 'mercadona_operations'
    and indexname = 'mercadona_operations_one_pending'
) as ok;

select 'lease solo service_role' as check,
  has_function_privilege('service_role', 'public.mercadona_claim_refresh(uuid,integer)', 'execute')
  and has_function_privilege('service_role', 'public.mercadona_release_refresh(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.mercadona_claim_refresh(uuid,integer)', 'execute') as ok;
