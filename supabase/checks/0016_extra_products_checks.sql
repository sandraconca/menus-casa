-- Comprobaciones de 0016_extra_products.sql. Ejecutar en el SQL Editor DESPUÉS de 0016.
-- No cambia nada: las pruebas se deshacen al terminar. Todas las filas deben salir ok = true
-- (o null si no hay hogar/lista con la que probar).

drop table if exists pg_temp.c16;
create temp table c16 (n int, prueba text, ok boolean, detalle text);

-- 1. Estructura.
do $$
declare ok boolean;
begin
  ok := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_extras' and column_name = 'product_id')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_extras' and column_name = 'buy_qty')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_extras' and column_name = 'buy_unit')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_extras' and column_name = 'buy_format')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_extras' and column_name = 'bought_qty')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'shopping_list_extras_product');
  insert into c16 values (1, 'Columnas e índice de producto extra', ok, case when ok then '0016 aplicada' else 'falta algo' end);
end $$;

-- 2. Un miembro puede añadir un extra de producto, no se duplica la fila y puede quitarlo.
do $$
declare ok boolean := false; msg text; hh uuid; lid uuid; uid uuid; duplicado boolean := false;
begin
  select l.household_id, l.id, m.user_id into hh, lid, uid
  from shopping_lists l join household_members m on m.household_id = l.household_id limit 1;
  if lid is null or uid is null then
    insert into c16 values (2, 'Producto extra del propio hogar', null, 'sin listas o miembros para probar');
    return;
  end if;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from shopping_list_extras where list_id = lid and product_id = 'prueba-0016';
    insert into shopping_list_extras (household_id, list_id, name, section, product_id, context, buy_qty, buy_unit, buy_format)
    values (hh, lid, 'Prueba', 'Despensa', 'prueba-0016', 'datania', 2, 'envases', 'f');
    begin
      insert into shopping_list_extras (household_id, list_id, name, section, product_id, context, buy_qty, buy_unit, buy_format)
      values (hh, lid, 'Prueba', 'Despensa', 'prueba-0016', 'datania', 1, 'envases', 'f');
    exception when unique_violation then duplicado := true;
    end;
    delete from shopping_list_extras where list_id = lid and product_id = 'prueba-0016';
    ok := duplicado;
    msg := case when ok then 'inserta, no duplica y borra' else 'la clave no evitó el duplicado' end;
    raise exception 'deshacer';
  exception
    when others then
      ok := coalesce(ok, false);
      msg := coalesce(msg, sqlerrm);
  end;
  insert into c16 values (2, 'Producto extra del propio hogar', ok, msg);
end $$;

-- 3. Un usuario de otro hogar no puede añadir un producto extra en esa lista.
do $$
declare ok boolean := false; msg text; hh uuid; lid uuid;
begin
  select l.household_id, l.id into hh, lid from shopping_lists l limit 1;
  if lid is null then
    insert into c16 values (3, 'Producto extra protegido por hogar', null, 'sin listas para probar');
    return;
  end if;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into shopping_list_extras (household_id, list_id, name, section, product_id, context, buy_qty, buy_unit, buy_format)
    values (hh, lid, 'Ajeno', 'Despensa', 'prueba-0016', 'datania', 1, 'envases', 'f');
    msg := 'se pudo escribir en otro hogar';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c16 values (3, 'Producto extra protegido por hogar', ok, msg);
end $$;

select n, prueba, ok, detalle from c16 order by n;
