-- Comprobaciones de 0020. No muestra datos privados: cada fila debe salir con ok = true.
select 'tipo postre' as check,
  'postre' = any(enum_range(null::dish_role)::text[]) as ok;

select 'guardar receta importada: respeta el tipo' as check,
  pg_get_functiondef('public.save_ai_dish(uuid,jsonb,text,jsonb)'::regprocedure) like '%''postre''%' as ok;

select 'guardar receta importada: la app puede' as check,
  has_function_privilege('authenticated', 'public.save_ai_dish(uuid,jsonb,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.save_ai_dish(uuid,jsonb,text,jsonb)', 'execute') as ok;

select 'platos: la app puede cambiar el tipo' as check,
  has_table_privilege('authenticated', 'public.dishes', 'update') as ok;
