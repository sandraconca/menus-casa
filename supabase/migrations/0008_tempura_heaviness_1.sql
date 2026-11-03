-- 0008_tempura_heaviness_1.sql · Verduritas en tempura: contundencia 2 → 1.
-- Como acompañamiento su contundencia se suma a la del plato; con 2 casi nunca cabía sin romper
-- «Comida y cena complementarias» (suma máxima 4), así que el generador no la añadía nunca.
update dishes set heaviness = 1 where lower(btrim(name)) = 'verduritas en tempura';
