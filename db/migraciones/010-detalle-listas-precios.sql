-- =====================================================================
-- Migracion 010 · detalle de listas de precios: los dos tipos de precio
--
-- `productos_listas_precios` existia desde el esquema original con
-- `cantidad_um` y `precio`, pero sin nada que dijera CUAL de los dos manda.
-- Una fila con los dos cargados, o con ninguno, era legal — y el precio de un
-- producto no puede depender de cual de las dos columnas mire quien consulta.
--
-- Decision de la usuaria: un renglon tiene UN tipo de precio, y hay dos:
--
--   * `estatico`          -> `precio` fijo. No lo mueve nada.
--   * `unidad_monetaria`  -> `cantidad_um` unidades monetarias. El precio
--                            sale de multiplicarlas por el valor que la
--                            CABECERA de la lista le da a esa unidad.
--
-- Enum explicito y no "si precio es NULL entonces es UM": el dia que aparezca
-- un tercer tipo, una regla implicita en la nulidad de dos columnas no tiene
-- donde crecer, y mientras tanto obliga a cada consulta a repetir la
-- inferencia. Mismo criterio que la migracion 004 con `clasificacion`.
--
-- -------------------------------------------------------------------------
-- `valor_um` DEJA DE SER UN FACTOR
--
-- La migracion 004 lo documento como "factor que se aplica sobre los precios
-- heredados". Eso fue una suposicion de cuando el detalle no existia, y la
-- usuaria pidio lo contrario: `valor_um` es el VALOR de la unidad monetaria
-- de la lista — que es, literalmente, lo que el nombre de la columna dice y
-- lo que el esquema original queria con el par `cantidad_um` / `valor_um`.
--
-- La diferencia no es de palabras. Como factor, cambiar `valor_um` movia
-- TODOS los precios heredados, los estaticos incluidos. Como valor de la
-- unidad monetaria mueve solo los renglones `unidad_monetaria`, que es
-- exactamente lo que se pidio: «actualizar el valor de la unidad monetaria de
-- la base actualiza el de las hijas, pero no actualiza los precios
-- estaticos».
--
-- Y por eso `valor_um` NULL pasa a significar HEREDA EL DE LA BASE (recursivo,
-- hasta la primera lista de la cadena que lo tenga cargado), y no "esta lista
-- no deriva de ninguna". Un `1.00` puesto por defecto al crear la hija —lo
-- que hacia el servicio— habria significado "tengo mi propio valor, no me
-- toques", y la herencia que se pidio no habria ocurrido nunca.
--
-- Esto rompe la pantalla de cabecera que ya esta en el frontend (lee
-- `valorUm` como factor y lo explica como porcentaje de recargo). Esta
-- anotado en docs/arquitectura/contrato-api.md con el antes y el despues; no
-- es algo que se pueda hacer compatible, porque el mismo numero significaba
-- otra cosa.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/010-detalle-listas-precios.sql db:/tmp/m10.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m10.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1. El tipo de precio del renglon
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_precio_lista') THEN
    CREATE TYPE tipo_precio_lista AS ENUM ('estatico', 'unidad_monetaria');
  END IF;
END
$$;

ALTER TABLE productos_listas_precios
  ADD COLUMN IF NOT EXISTS tipo_precio tipo_precio_lista;

-- Las filas existentes (ninguna hoy: la tabla esta vacia) se clasifican por
-- lo que tengan cargado y no por el default del tipo. Adivinar hacia
-- 'estatico' una fila con `cantidad_um` cargada le cambiaria el precio.
UPDATE productos_listas_precios
   SET tipo_precio = CASE
         WHEN precio IS NOT NULL THEN 'estatico'::tipo_precio_lista
         ELSE 'unidad_monetaria'::tipo_precio_lista
       END
 WHERE tipo_precio IS NULL;

-- ---------------------------------------------------------------------
-- 2. `cantidad_um` pasa a admitir NULL
--
-- Era `NOT NULL DEFAULT 0`, y con el enum eso obliga a que un renglon
-- estatico guarde un 0 que no significa nada. Peor: "0 unidades monetarias"
-- es un precio valido (producto bonificado), asi que el 0 no puede ser a la
-- vez el valor y la ausencia de valor. NULL es la ausencia.
-- ---------------------------------------------------------------------
ALTER TABLE productos_listas_precios ALTER COLUMN cantidad_um DROP DEFAULT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'basalto' AND table_name = 'productos_listas_precios'
       AND column_name = 'cantidad_um' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE productos_listas_precios ALTER COLUMN cantidad_um DROP NOT NULL;
  END IF;
END
$$;

UPDATE productos_listas_precios
   SET cantidad_um = NULL
 WHERE tipo_precio = 'estatico' AND cantidad_um IS NOT NULL;

UPDATE productos_listas_precios
   SET precio = NULL
 WHERE tipo_precio = 'unidad_monetaria' AND precio IS NOT NULL;

-- ---------------------------------------------------------------------
-- 3. El tipo y las columnas no pueden contradecirse
--
-- Aca esta la mitad del valor de la migracion: sin el check, el enum es un
-- comentario. Con el, es imposible guardar un renglon del que no se sepa
-- cuanto vale.
-- ---------------------------------------------------------------------
ALTER TABLE productos_listas_precios DROP CONSTRAINT IF EXISTS plp_tipo_precio_chk;

ALTER TABLE productos_listas_precios
  ADD CONSTRAINT plp_tipo_precio_chk CHECK (
    (tipo_precio = 'estatico'
       AND precio IS NOT NULL AND cantidad_um IS NULL)
    OR
    (tipo_precio = 'unidad_monetaria'
       AND cantidad_um IS NOT NULL AND precio IS NULL)
  );

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'basalto' AND table_name = 'productos_listas_precios'
       AND column_name = 'tipo_precio' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE productos_listas_precios ALTER COLUMN tipo_precio SET NOT NULL;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 4. Los `valor_um` que se cargaron como factor
--
-- Las listas derivadas que hay en la base tienen `valor_um` cargado con la
-- semantica vieja: 1.00 lo ponia el servicio por defecto ("mismo precio que
-- la base") y 1.25 lo escribio alguien probando el recargo del 25%.
--
-- Un factor no se convierte en un valor de unidad monetaria: son numeros de
-- dimension distinta. Lo unico honesto es dejarlas HEREDANDO (NULL), que es
-- lo que el 1.00 queria decir, y avisar por pantalla cual tenia un factor
-- distinto de 1 para que quien la usaba le cargue un valor de verdad si lo
-- necesita.
--
-- Las listas RAIZ no se tocan: ahi el numero ya se lee bien como "una unidad
-- monetaria vale esto".
-- ---------------------------------------------------------------------
DO $$
DECLARE
  con_factor text;
BEGIN
  SELECT string_agg(codigo || ' (' || valor_um || ')', ', ' ORDER BY codigo)
    INTO con_factor
    FROM listas_precios
   WHERE id_lista_base IS NOT NULL
     AND valor_um IS NOT NULL
     AND valor_um <> 1.00;

  IF con_factor IS NOT NULL THEN
    RAISE NOTICE 'Listas derivadas que tenian un FACTOR distinto de 1 y quedan heredando el valor de la base: %', con_factor;
    RAISE NOTICE 'Si alguna necesitaba un valor de unidad monetaria propio, hay que cargarselo a mano.';
  END IF;
END
$$;

UPDATE listas_precios
   SET valor_um = NULL
 WHERE id_lista_base IS NOT NULL
   AND valor_um IS NOT NULL;

-- ---------------------------------------------------------------------
-- 5. La cadena de herencia, en un solo lugar
--
-- Todo el detalle se apoya en la misma pregunta: "partiendo de esta lista,
-- cuales son sus ancestros y en que orden". Con eso se resuelven las dos
-- herencias:
--
--   * el `valor_um` efectivo = el de la primera lista de la cadena que lo
--     tenga cargado;
--   * el renglon de un producto = el de la primera lista de la cadena que
--     tenga fila para ese producto.
--
-- Va como funcion y no repetido en cada consulta porque son cuatro consultas
-- que tienen que coincidir exactamente: si una recorre la cadena distinto que
-- otra, el precio que muestra la grilla deja de ser el que guarda el PUT, y
-- eso es un bug de plata que no da ningun error.
--
-- `nivel` 0 es la lista consultada; 1 su base; 2 la base de la base. El tope
-- de 50 es un cinturon: hoy `id_lista_base` no es editable y una lista solo
-- puede derivar de una que ya existe, asi que un ciclo no se puede armar por
-- la API. Si alguna vez se arma a mano en la base, esto devuelve un resultado
-- raro en vez de colgar el servidor.
--
-- STABLE y no VOLATILE: no escribe, y dejarlo marcado permite que el planner
-- la llame una vez por consulta en vez de una por fila.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cadena_lista_precio(p_id_lista uuid)
  RETURNS TABLE (id_lista_precio uuid, codigo varchar, valor_um numeric, nivel integer)
  LANGUAGE sql
  STABLE
  SET search_path = basalto, public
AS $fn$
  WITH RECURSIVE cadena AS (
    SELECT l.id_lista_precio, l.codigo, l.id_lista_base, l.valor_um, 0 AS nivel
      FROM listas_precios l
     WHERE l.id_lista_precio = p_id_lista
    UNION ALL
    SELECT b.id_lista_precio, b.codigo, b.id_lista_base, b.valor_um, c.nivel + 1
      FROM cadena c
      JOIN listas_precios b ON b.id_lista_precio = c.id_lista_base
     WHERE c.nivel < 50
  )
  SELECT c.id_lista_precio, c.codigo, c.valor_um, c.nivel
    FROM cadena c
   ORDER BY c.nivel;
$fn$;

COMMENT ON FUNCTION cadena_lista_precio(uuid) IS
  'La lista y sus bases, de la mas cercana (nivel 0 = ella misma) a la mas lejana. Base de las dos herencias: el valor_um efectivo es el de la primera fila con valor_um no nulo, y el renglon de un producto es el de la primera fila que tenga fila para ese producto.';

-- ---------------------------------------------------------------------
-- 6. Indice para la grilla
--
-- La consulta del detalle recorre la cadena de herencia y toma las filas de
-- VARIAS listas de una sola vez. `plp_lista_precio_idx` cubre el filtro por
-- lista, y el par (id_lista_precio, id_producto) ya existe en el UNIQUE
-- `plp_uq` pero con las columnas al reves, que no sirve para ese recorrido.
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS plp_lista_producto_idx
  ON productos_listas_precios (id_lista_precio, id_producto);

-- ---------------------------------------------------------------------
-- 7. Comentarios: la semantica vive en la base, no solo en el contrato
-- ---------------------------------------------------------------------
COMMENT ON COLUMN productos_listas_precios.tipo_precio IS
  'estatico = manda `precio` y no lo mueve nada. unidad_monetaria = manda `cantidad_um`, y el precio es cantidad_um * el valor_um resuelto de la lista que se consulta.';

COMMENT ON COLUMN productos_listas_precios.cantidad_um IS
  'Unidades monetarias que cuesta el producto. Solo en renglones unidad_monetaria; NULL en los estaticos. 0 es un precio valido (bonificado).';

COMMENT ON COLUMN productos_listas_precios.precio IS
  'Precio fijo. Solo en renglones estaticos; NULL en los de unidad monetaria. No lo cambia el valor_um de ninguna lista.';

COMMENT ON COLUMN listas_precios.valor_um IS
  'Valor de la unidad monetaria de la lista. NULL = hereda el de la lista base (recursivo). Cambiarlo cambia los renglones unidad_monetaria de esta lista y de las hijas que no tengan el propio; NO toca los precios estaticos.';

COMMENT ON COLUMN listas_precios.id_lista_base IS
  'Lista de la que hereda. Relacion permanente, en dos planos: los renglones (un producto sin fila propia se resuelve con la de la base, recursivo) y el valor_um (cuando esta en NULL). Las filas propias de la hija sobreescriben las de la base.';

-- ---------------------------------------------------------------------
SELECT l.codigo,
       l.clasificacion,
       l.valor_um,
       b.codigo AS base,
       count(plp.*) FILTER (WHERE plp.tipo_precio = 'estatico')         AS estaticos,
       count(plp.*) FILTER (WHERE plp.tipo_precio = 'unidad_monetaria') AS por_um
  FROM listas_precios l
  LEFT JOIN listas_precios b ON b.id_lista_precio = l.id_lista_base
  LEFT JOIN productos_listas_precios plp ON plp.id_lista_precio = l.id_lista_precio
 GROUP BY l.codigo, l.clasificacion, l.valor_um, b.codigo
 ORDER BY l.codigo;
