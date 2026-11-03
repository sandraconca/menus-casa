-- 0011_recipe_steps.sql · «Cómo se hace» de cada plato: texto opcional, un paso por línea
-- (la ficha los numera sola). Se puede ejecutar más de una vez.
alter table dishes add column if not exists recipe_steps text;
