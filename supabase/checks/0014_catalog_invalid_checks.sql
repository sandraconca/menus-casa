-- Comprobaciones de 0014_catalog_invalid.sql. Ejecutar en el SQL Editor de Supabase DESPUÉS de 0014.
-- No cambia nada: la prueba se deshace al terminar. El resultado debe salir con ok = true.

drop table if exists pg_temp.c14;
create temp table c14 (n int, prueba text, ok boolean, detalle text);

-- Una ficha rechazada por validación conserva su última ficha válida y no se marca ausente;
-- una ficha que de verdad desaparece de la copia sí se marca.
do $$
declare
  ok boolean := false;
  paso2 boolean := false;
  msg text;
  i1 uuid := gen_random_uuid();
  i2 uuid := gen_random_uuid();
  i3 uuid := gen_random_uuid();
begin
  begin
    -- 1. Copia válida inicial: a y b.
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count)
    values (i1, 'prueba-0014', 'prueba', current_date, '{9999}', 2);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0014', 'a', 'A', 9999, 'envase', 'a', current_date, i1),
           ('prueba-0014', 'b', 'B', 9999, 'envase', 'b', current_date, i1);
    perform catalog_activate(i1);

    -- 2. Nueva copia: a cambia, c entra y b llega con una ficha que el adaptador rechaza.
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count, invalid_ids, invalid_count)
    values (i2, 'prueba-0014', 'prueba', current_date, '{9999}', 2, '{b}', 1);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0014', 'a', 'A2', 9999, 'envase', 'a', current_date, i2),
           ('prueba-0014', 'c', 'C', 9999, 'envase', 'c', current_date, i2);
    perform catalog_activate(i2);

    paso2 := (select name from catalog_products where context = 'prueba-0014' and id = 'a') = 'A2'
      and (select name from catalog_products where context = 'prueba-0014' and id = 'b') = 'B'
      and (select absent_since is null from catalog_products where context = 'prueba-0014' and id = 'b')
      and (select name from catalog_products where context = 'prueba-0014' and id = 'c') = 'C'
      and (select invalid_count from catalog_imports where id = i2) = 1;
    msg := case when paso2 then 'b conserva su ficha válida y no se marca ausente' else 'resultado inesperado tras 0014' end;

    -- 3. La siguiente copia ya no trae b ni lo declara inválido: ahora sí es una ausencia.
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count)
    values (i3, 'prueba-0014', 'prueba', current_date, '{9999}', 2);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0014', 'a', 'A3', 9999, 'envase', 'a', current_date, i3),
           ('prueba-0014', 'c', 'C', 9999, 'envase', 'c', current_date, i3);
    perform catalog_activate(i3);

    ok := paso2 and (select absent_since is not null from catalog_products where context = 'prueba-0014' and id = 'b');
    msg := case when ok then 'b se marca ausente cuando de verdad deja de venir' else msg end;
    raise exception 'deshacer';
  exception
    when others then
      ok := coalesce(ok, false);
      msg := coalesce(msg, sqlerrm);
  end;
  insert into c14 values (1, 'Una ficha rechazada no se marca ausente; una que desaparece, sí', ok, msg);
end $$;

select n, prueba, ok, detalle from c14 order by n;
