-- 0003_grants.sql · Permisos de tabla para los usuarios con sesión iniciada.
-- Este proyecto de Supabase no concede SELECT/INSERT/UPDATE/DELETE automáticamente a las tablas
-- creadas por SQL. Sin estos permisos la app recibe "42501 permission denied" aunque RLS lo permita.
-- RLS sigue decidiendo QUÉ filas ve cada uno; esto solo abre la puerta de la tabla.
-- El rol anon (sin sesión) no recibe nada.

grant usage on schema public to authenticated;

-- Hogares y miembros: solo lectura desde la app (se dan de alta a mano en el editor SQL).
grant select on households, household_members to authenticated;

grant select, insert, update, delete
  on dishes, weekly_menus, menu_slots, default_slots, rules
  to authenticated;

-- Tablas que creen futuras migraciones (ejecutadas desde el editor SQL): mismos permisos por defecto.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
