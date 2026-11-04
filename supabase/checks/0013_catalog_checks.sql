-- Comprobaciones de 0013_catalog.sql. Ejecutar en el SQL Editor de Supabase DESPUÉS de 0013.
-- No cambia nada: cada prueba se deshace al terminar. El resultado es una tabla: todas las filas
-- deben salir con ok = true.

drop table if exists pg_temp.c13;
create temp table c13 (n int, prueba text, ok boolean, detalle text);
grant insert on c13 to authenticated;

-- 1. Un usuario de la app no puede escribir en el catálogo.
do $$
declare ok boolean; msg text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into catalog_products (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('datania', 'x-prueba', 'Prueba', 1, 'envase', 'prueba', current_date, gen_random_uuid());
    msg := 'se pudo añadir un producto';
    raise exception 'deshacer';
  exception
    -- Tiene que fallar por permisos de tabla, no solo por RLS.
    when insufficient_privilege then ok := sqlerrm like 'permission denied%'; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (1, 'La app no puede añadir productos', ok, msg);
end $$;

do $$
declare ok boolean; msg text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    update catalog_products set name = name;
    delete from catalog_products;
    msg := 'se pudo cambiar o borrar';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (2, 'La app no puede cambiar ni borrar productos', ok, msg);
end $$;

do $$
declare ok boolean; msg text;
begin
  begin
    set local role authenticated;
    perform count(*) from catalog_staging;
    msg := 'se pudo leer la carga';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (3, 'La app no ve el área de carga', ok, msg);
end $$;

do $$
declare ok boolean; msg text;
begin
  begin
    set local role authenticated;
    perform catalog_activate(gen_random_uuid());
    msg := 'se pudo activar';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (4, 'La app no puede activar importaciones', ok, msg);
end $$;

do $$
declare ok boolean; msg text;
begin
  begin
    set local role authenticated;
    perform count(*) from catalog_products;
    perform count(*) from catalog_imports;
    ok := true; msg := 'lee el catálogo';
    raise exception 'deshacer';
  exception
    when others then ok := coalesce(ok, false); msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (5, 'La app sí puede leer el catálogo', ok, msg);
end $$;

-- 6. Importación interrumpida: si falta parte de la carga no se activa nada.
do $$
declare ok boolean; msg text; imp uuid := gen_random_uuid(); before int; after int;
begin
  select count(*) into before from catalog_products;
  begin
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count)
    values (imp, 'prueba-0013', 'prueba', current_date, '{9999}', 3);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0013', 'a', 'A', 9999, 'envase', 'a', current_date, imp),
           ('prueba-0013', 'b', 'B', 9999, 'envase', 'b', current_date, imp);
    perform catalog_activate(imp);
    msg := 'se activó una carga incompleta';
    raise exception 'deshacer';
  exception
    when others then
      select count(*) into after from catalog_products;
      ok := msg is null and sqlerrm like 'Carga incompleta%' and after = before;
      msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (6, 'Una carga incompleta no se activa', ok, msg);
end $$;

-- 7. Importación completa: se activa; marca ausente lo que no vino, solo dentro de su ámbito.
do $$
declare ok boolean; msg text; i1 uuid := gen_random_uuid(); i2 uuid := gen_random_uuid();
begin
  begin
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count)
    values (i1, 'prueba-0013', 'prueba', current_date, '{9998,9999}', 3);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0013', 'a', 'A', 9999, 'envase', 'a', current_date, i1),
           ('prueba-0013', 'b', 'B', 9999, 'envase', 'b', current_date, i1),
           ('prueba-0013', 'c', 'C', 9998, 'envase', 'c', current_date, i1);
    perform catalog_activate(i1);
    -- Segunda importación solo de la categoría 9999 y sin «b».
    insert into catalog_imports (id, context, source, source_date, category_ids, expected_count)
    values (i2, 'prueba-0013', 'prueba', current_date, '{9999}', 1);
    insert into catalog_staging (context, id, name, category_id, selling_method, search, price_date, import_id)
    values ('prueba-0013', 'a', 'A2', 9999, 'envase', 'a', current_date, i2);
    begin
      perform catalog_activate(i2);
      msg := 'se activó con muchos menos productos';
    exception when others then
      -- Rechazada por traer muchos menos productos que la anterior: correcto. Se fuerza con 1 de 1.
      update catalog_imports set product_count = 1 where id = i1;
      perform catalog_activate(i2);
    end;
    ok := msg is null
      and (select name from catalog_products where context = 'prueba-0013' and id = 'a') = 'A2'
      and (select absent_since is not null from catalog_products where context = 'prueba-0013' and id = 'b')
      and (select absent_since is null from catalog_products where context = 'prueba-0013' and id = 'c')
      and not exists (select 1 from catalog_staging where import_id in (i1, i2));
    msg := coalesce(msg, case when ok then 'a actualizado, b ausente, c (otro ámbito) intacto' else 'resultado inesperado' end);
    raise exception 'deshacer';
  exception
    when others then ok := coalesce(ok, false); msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (7, 'Una carga completa se activa y marca ausencias de su ámbito', ok, msg);
end $$;

-- 8. Un usuario que no es del hogar no puede guardar un producto habitual en ese hogar.
do $$
declare ok boolean; msg text; hid uuid; iid uuid;
begin
  select household_id, id into hid, iid from ingredients limit 1;
  if hid is null then
    insert into c13 values (8, 'Habituales protegidos por hogar', null, 'sin ingredientes para probar');
    return;
  end if;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into household_products (household_id, ingredient_id, product_id) values (hid, iid, 'x');
    msg := 'se pudo guardar en otro hogar';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c13 values (8, 'Habituales protegidos por hogar', ok, msg);
end $$;

select n, prueba, ok, detalle from c13 order by n;
