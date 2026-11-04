-- Comprobaciones de 0015_purchase.sql. Ejecutar en el SQL Editor DESPUÉS de 0015.
-- No cambia nada: las pruebas se deshacen al terminar. Todas las filas deben salir con ok = true
-- (o null si no hay ningún hogar/lista con el que probar).

drop table if exists pg_temp.c15;
create temp table c15 (n int, prueba text, ok boolean, detalle text);

-- 1. Estructura.
do $$
declare ok boolean;
begin
  ok := to_regclass('public.shopping_purchases') is not null
    and to_regclass('public.product_equivalences') is not null
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_ingredients' and column_name = 'have_amounts')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shopping_list_ingredients' and column_name = 'bought_amounts');
  insert into c15 values (1, 'Tablas y columnas de 0015', ok, case when ok then 'shopping_purchases, product_equivalences y cantidades' else 'falta algo' end);
end $$;

-- 2. Un usuario que no es del hogar no puede escribir una cantidad manual.
do $$
declare ok boolean := false; msg text; hh uuid; lid uuid;
begin
  select l.household_id, l.id into hh, lid from shopping_lists l limit 1;
  if lid is null then
    insert into c15 values (2, 'Compra manual protegida por hogar', null, 'sin listas para probar');
    return;
  end if;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into shopping_purchases (household_id, list_id, context, product_id, buy_qty, buy_unit, buy_format)
    values (hh, lid, 'prueba-0015', 'x', 1, 'envases', 'x');
    msg := 'se pudo escribir en otro hogar';
    raise exception 'deshacer';
  exception
    when insufficient_privilege then ok := true; msg := sqlerrm;
    when others then ok := false; msg := coalesce(msg, sqlerrm);
  end;
  insert into c15 values (2, 'Compra manual protegida por hogar', ok, msg);
end $$;

-- 3. Un miembro puede guardar su compra y la clave lista+contexto+producto es única.
do $$
declare ok boolean := false; msg text; hh uuid; lid uuid; uid uuid; duplicado boolean := false;
begin
  select l.household_id, l.id, m.user_id into hh, lid, uid
  from shopping_lists l join household_members m on m.household_id = l.household_id limit 1;
  if lid is null or uid is null then
    insert into c15 values (3, 'Compra manual del propio hogar', null, 'sin listas o miembros para probar');
    return;
  end if;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from shopping_purchases where list_id = lid and context = 'prueba-0015' and product_id = 'x';
    insert into shopping_purchases (household_id, list_id, context, product_id, buy_qty, buy_unit, buy_format)
    values (hh, lid, 'prueba-0015', 'x', 2, 'envases', 'f');
    begin
      insert into shopping_purchases (household_id, list_id, context, product_id, buy_qty, buy_unit, buy_format)
      values (hh, lid, 'prueba-0015', 'x', 3, 'envases', 'f');
    exception when unique_violation then duplicado := true;
    end;
    delete from shopping_purchases where list_id = lid and context = 'prueba-0015' and product_id = 'x';
    ok := duplicado;
    msg := case when ok then 'inserta, no duplica y borra' else 'la clave no evitó el duplicado' end;
    raise exception 'deshacer';
  exception
    when others then
      ok := coalesce(ok, false);
      msg := coalesce(msg, sqlerrm);
  end;
  insert into c15 values (3, 'Compra manual del propio hogar', ok, msg);
end $$;

-- 4. Equivalencia: protegida por hogar y utilizable por sus miembros.
do $$
declare ok boolean := false; msg text; hh uuid; uid uuid; otro boolean := false;
begin
  select l.household_id, m.user_id into hh, uid
  from shopping_lists l join household_members m on m.household_id = l.household_id limit 1;
  if hh is null or uid is null then
    insert into c15 values (4, 'Equivalencias por hogar', null, 'sin hogares o miembros para probar');
    return;
  end if;
  begin
    -- Otro usuario no puede escribir en ese hogar.
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      insert into product_equivalences (household_id, context, product_id, format, piece_grams)
      values (hh, 'prueba-0015', 'x', 'f', 100);
    exception when insufficient_privilege then otro := true;
    end;

    -- Un miembro sí puede guardar, leer y borrar la suya.
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from product_equivalences where household_id = hh and context = 'prueba-0015' and product_id = 'x';
    insert into product_equivalences (household_id, context, product_id, format, piece_grams)
    values (hh, 'prueba-0015', 'x', 'f', 100);
    perform count(*) from product_equivalences where household_id = hh and context = 'prueba-0015' and product_id = 'x';
    delete from product_equivalences where household_id = hh and context = 'prueba-0015' and product_id = 'x';
    ok := otro;
    msg := case when otro then 'otro hogar no escribe; el miembro sí' else 'otro hogar pudo escribir' end;
    raise exception 'deshacer';
  exception
    when others then
      ok := coalesce(ok, false);
      msg := coalesce(msg, sqlerrm);
  end;
  insert into c15 values (4, 'Equivalencias por hogar', ok, msg);
end $$;

select n, prueba, ok, detalle from c15 order by n;
