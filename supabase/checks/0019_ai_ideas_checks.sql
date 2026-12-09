-- Comprobaciones de 0019. No muestra datos privados: cada fila debe salir con ok = true.
select 'columna ai_created_at' as check, exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'dishes' and column_name = 'ai_created_at'
) as ok;

select 'tablas' as check,
  to_regclass('public.ai_preferences') is not null and to_regclass('public.ai_usage') is not null as ok;

select 'rls activo' as check,
  bool_and(relrowsecurity) as ok
from pg_class
where oid in ('public.ai_preferences'::regclass, 'public.ai_usage'::regclass);

select 'gustos: la app puede leer y guardar' as check,
  has_table_privilege('authenticated', 'public.ai_preferences', 'select')
  and has_table_privilege('authenticated', 'public.ai_preferences', 'insert')
  and has_table_privilege('authenticated', 'public.ai_preferences', 'update') as ok;

select 'contador: la app no puede escribir' as check,
  not has_table_privilege('authenticated', 'public.ai_usage', 'insert')
  and not has_table_privilege('authenticated', 'public.ai_usage', 'update') as ok;

select 'cupo: solo el servidor' as check,
  has_function_privilege('service_role', 'public.ai_take_quota(uuid,integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.ai_take_quota(uuid,integer)', 'execute') as ok;

select 'guardar plato: la app puede' as check,
  has_function_privilege('authenticated', 'public.save_ai_dish(uuid,jsonb,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.save_ai_dish(uuid,jsonb,text,jsonb)', 'execute') as ok;
