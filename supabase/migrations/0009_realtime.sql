-- 0009_realtime.sql · Sincronización entre los dos móviles con Supabase Realtime.
-- Publica weekly_menus y menu_slots para que la app reciba al momento los cambios del otro móvil.
-- Realtime respeta RLS: cada uno solo recibe los cambios de su hogar.
-- Se puede ejecutar más de una vez: solo añade las tablas que aún no estén publicadas.
do $$
declare t text;
begin
  foreach t in array array['weekly_menus', 'menu_slots'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
