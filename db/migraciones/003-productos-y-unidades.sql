-- =====================================================================
-- Migracion 003 · productos: booleanos reales, unidades de medida y reglas
--
-- Tres cosas:
--   1. compra / venta / inventario pasan de BIT(1) a BOOLEAN
--   2. unidad_medida deja de ser texto libre y pasa a un catalogo con FK
--   3. CHECK: un servicio no se stockea
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/003-productos-y-unidades.sql db:/tmp/m3.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m3.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1) BIT(1) -> BOOLEAN
--
-- Por que importa y no es cosmetico: BIT en PostgreSQL es una cadena de
-- bits, no un booleano. El driver de Node la entrega como la CADENA "0" o
-- "1", y en JavaScript `Boolean("0") === true`. O sea que un producto sin
-- ninguna marca llegaria al cliente como marcado en las tres, sin un solo
-- error en ningun log. Es un bug silencioso y plausible, el peor tipo.
--
-- Se migra en lugar de taparlo en el mapeo porque asi desaparece la clase
-- entera de problema: cualquier consulta nueva que alguien escriba manana
-- recibe un booleano de verdad sin tener que acordarse de convertirlo.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  col text;
BEGIN
  FOREACH col IN ARRAY ARRAY['venta', 'compra', 'inventario'] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'basalto' AND table_name = 'productos'
         AND column_name = col AND data_type = 'bit'
    ) THEN
      /* El DEFAULT se cae primero: un default '0'::bit no sobrevive al
         cambio de tipo y bloquearia el ALTER. */
      EXECUTE format('ALTER TABLE productos ALTER COLUMN %I DROP DEFAULT', col);
      EXECUTE format(
        'ALTER TABLE productos ALTER COLUMN %I TYPE boolean USING (%I = %L::bit(1))',
        col, col, '1'
      );
      EXECUTE format('ALTER TABLE productos ALTER COLUMN %I SET DEFAULT false', col);
      EXECUTE format('ALTER TABLE productos ALTER COLUMN %I SET NOT NULL', col);
      RAISE NOTICE 'productos.% migrada de bit a boolean', col;
    END IF;
  END LOOP;
END
$$;

COMMENT ON COLUMN productos.compra IS 'Se puede comprar (entra en comprobantes de proveedor).';
COMMENT ON COLUMN productos.venta IS 'Se puede vender (entra en comprobantes de cliente y listas de precios).';
COMMENT ON COLUMN productos.inventario IS 'Se stockea. Incompatible con tipo = servicio.';

-- ---------------------------------------------------------------------
-- 2) Catalogo de unidades de medida
--
-- Reemplaza el varchar(45) libre. Sin catalogo conviven 'unidad', 'Unidad',
-- 'u.', 'UN' y 'UNIDAD' en la misma columna, y despues no hay forma de
-- agrupar ni totalizar sin limpiar los datos a mano.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS unidades_medida (
  id_unidad_medida uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Clave corta y estable, del mismo alfabeto que los demas codigos del
  -- sistema: viaja en query params y no hay que escaparla nunca.
  codigo           varchar(15)  NOT NULL,
  descripcion      varchar(60)  NOT NULL,
  -- Abreviatura para mostrar junto a una cantidad ("12 kg").
  simbolo          varchar(10)  NOT NULL,
  orden            smallint     NOT NULL DEFAULT 0,
  activo           boolean      NOT NULL DEFAULT true,
  -- Las del seed no se borran: hay productos y documentos que las nombran.
  es_del_sistema   boolean      NOT NULL DEFAULT false,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unidades_codigo_chk      CHECK (codigo ~ '^[a-z][a-z0-9_]{0,14}$'),
  CONSTRAINT unidades_descripcion_chk CHECK (btrim(descripcion) <> ''),
  CONSTRAINT unidades_simbolo_chk     CHECK (btrim(simbolo) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS unidades_codigo_uq ON unidades_medida (lower(codigo));

DROP TRIGGER IF EXISTS unidades_set_fecha_actualizacion ON unidades_medida;
CREATE TRIGGER unidades_set_fecha_actualizacion
  BEFORE UPDATE ON unidades_medida
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

COMMENT ON TABLE unidades_medida IS 'Catalogo cerrado de unidades de medida de productos.';

-- INSERT ... SELECT ... NOT EXISTS y no ON CONFLICT: el indice unico es
-- sobre lower(codigo), que es una expresion, y ON CONFLICT no la puede
-- inferir desde la columna desnuda.
INSERT INTO unidades_medida (codigo, descripcion, simbolo, orden, es_del_sistema)
SELECT v.codigo, v.descripcion, v.simbolo, v.orden, true
  FROM (VALUES
          ('unidad',   'Unidad',         'u',     10),
          ('hora',     'Hora',           'h',     20),
          ('dia',      'Dia',            'd',     30),
          ('mes',      'Mes',            'mes',   40),
          ('kg',       'Kilogramo',      'kg',    50),
          ('g',        'Gramo',          'g',     60),
          ('litro',    'Litro',          'l',     70),
          ('metro',    'Metro',          'm',     80),
          ('m2',       'Metro cuadrado', 'm2',    90),
          ('m3',       'Metro cubico',   'm3',   100),
          ('km',       'Kilometro',      'km',   110),
          ('caja',     'Caja',           'caja', 120),
          ('pack',     'Pack',           'pack', 130),
          ('licencia', 'Licencia',       'lic',  140),
          ('usuario',  'Usuario',        'us',   150)
       ) AS v(codigo, descripcion, simbolo, orden)
 WHERE NOT EXISTS (
         SELECT 1 FROM unidades_medida u WHERE lower(u.codigo) = lower(v.codigo)
       );

-- ---------------------------------------------------------------------
-- 3) productos.unidad_medida (texto) -> id_unidad_medida (FK)
--
-- Se hace en tres pasos para que funcione aunque ya hubiera filas: se
-- agrega nullable, se rellena emparejando por texto, y recien despues se
-- exige NOT NULL. Las que no emparejen caen en 'unidad'.
-- ---------------------------------------------------------------------
ALTER TABLE productos ADD COLUMN IF NOT EXISTS id_unidad_medida uuid;

-- El relleno va con SQL dinamico, no con un UPDATE normal guardado por un
-- EXISTS en el WHERE: PostgreSQL parsea la sentencia completa ANTES de
-- evaluar cualquier condicion, asi que en la segunda aplicacion (cuando la
-- columna de texto ya se borro) fallaria al parsear con
-- "column p.unidad_medida does not exist". Con EXECUTE, el texto solo se
-- parsea si la columna existe.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'basalto' AND table_name = 'productos'
       AND column_name = 'unidad_medida'
  ) THEN
    EXECUTE $sql$
      UPDATE productos p
         SET id_unidad_medida = coalesce(
               (SELECT u.id_unidad_medida FROM unidades_medida u
                 WHERE lower(u.codigo) = lower(btrim(p.unidad_medida))
                    OR lower(u.descripcion) = lower(btrim(p.unidad_medida))
                    OR lower(u.simbolo) = lower(btrim(p.unidad_medida))
                 LIMIT 1),
               (SELECT u.id_unidad_medida FROM unidades_medida u WHERE u.codigo = 'unidad')
             )
       WHERE p.id_unidad_medida IS NULL
    $sql$;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema='basalto' AND table_name='productos'
       AND column_name='id_unidad_medida' AND is_nullable='YES'
  ) THEN
    /* Si quedara alguna sin unidad (tabla vacia incluida), se completa con
       la unidad por defecto antes de exigir NOT NULL. */
    UPDATE productos SET id_unidad_medida =
      (SELECT id_unidad_medida FROM unidades_medida WHERE codigo = 'unidad')
     WHERE id_unidad_medida IS NULL;

    ALTER TABLE productos ALTER COLUMN id_unidad_medida SET NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'productos_unidad_fk' AND conrelid = 'basalto.productos'::regclass
  ) THEN
    ALTER TABLE productos
      ADD CONSTRAINT productos_unidad_fk FOREIGN KEY (id_unidad_medida)
      REFERENCES unidades_medida (id_unidad_medida) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS productos_unidad_idx ON productos (id_unidad_medida);

-- La columna de texto se va. Con la FK puesta, dejarla seria una segunda
-- fuente de verdad para el mismo dato.
ALTER TABLE productos DROP COLUMN IF EXISTS unidad_medida;

-- ---------------------------------------------------------------------
-- 4) Un servicio no se stockea
--
-- Va como CHECK y no solo como validacion de la API: es una verdad del
-- dominio, no una preferencia de interfaz, y asi ninguna consulta directa
-- puede dejar la fila en ese estado.
--
-- Lo que NO va a la base es "al menos una de las tres marcas en true": eso
-- se valida en la API, para que un futuro estado de borrador no necesite
-- otra migracion.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'productos_servicio_inventario_chk'
       AND conrelid = 'basalto.productos'::regclass
  ) THEN
    ALTER TABLE productos
      ADD CONSTRAINT productos_servicio_inventario_chk
      CHECK (NOT (tipo = 'servicio' AND inventario));
  END IF;
END
$$;

-- ---------------------------------------------------------------------
SELECT column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'basalto' AND table_name = 'productos'
 ORDER BY ordinal_position;
