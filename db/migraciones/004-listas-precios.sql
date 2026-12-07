-- =====================================================================
-- Migracion 004 · listas de precios: clasificacion proveedor / cliente
--
-- La tabla no tenia nada que dijera si una lista es de compra o de venta,
-- que es la primera cosa que el modulo necesita distinguir.
--
-- Enum y no un booleano `es_proveedor`: el dia que aparezca una lista
-- interna o de costos, un booleano obliga a migrar datos y un enum solo
-- agrega un valor. Mismas palabras y mismo orden que `clasificacion_partner`
-- para que no haya dos vocabularios.
--
-- Tipo PROPIO y no `clasificacion_partner` reutilizado: compartir el tipo
-- haria que agregar 'interna' para listas lo agregue tambien a partners,
-- donde no tiene sentido.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/004-listas-precios.sql db:/tmp/m4.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m4.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- Tipo y columna
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'clasificacion_lista_precio') THEN
    CREATE TYPE clasificacion_lista_precio AS ENUM ('cliente', 'proveedor');
  END IF;
END
$$;

ALTER TABLE listas_precios
  ADD COLUMN IF NOT EXISTS clasificacion clasificacion_lista_precio;

-- La unica lista existente (BASE) la usan los dos partners del fixture, y
-- los dos son `cliente`, asi que ese es el valor coherente con los datos.
-- Si hace falta una base de proveedores, se crea como una lista nueva.
UPDATE listas_precios SET clasificacion = 'cliente' WHERE clasificacion IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'basalto' AND table_name = 'listas_precios'
       AND column_name = 'clasificacion' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE listas_precios ALTER COLUMN clasificacion SET NOT NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS listas_precios_clasificacion_idx
  ON listas_precios (clasificacion) WHERE activo;

COMMENT ON COLUMN listas_precios.clasificacion IS
  'cliente = lista de venta (productos con venta=true); proveedor = lista de compra (compra=true).';

-- ---------------------------------------------------------------------
-- La relacion con la lista base es PERMANENTE
--
-- Decision del usuario: una lista creada "copiando de" otra queda RELACIONADA
-- con ella. Si cambian los valores de la base, cambian los de la copiada; la
-- copiada puede ademas tener sus propias filas para los productos que
-- modifique.
--
-- Consecuencias que ya quedan asentadas aqui:
--   * `id_lista_base` sigue siendo ON DELETE RESTRICT, y eso es lo correcto:
--     borrar la base dejaria a las hijas sin de donde resolver sus precios.
--     (Con una copia de una sola vez habria correspondido SET NULL.)
--   * `valor_um` se conserva como factor sobre los precios heredados.
--
-- La resolucion de precios en si NO se implementa todavia: el modulo se pidio
-- explicitamente sin el detalle. Lo que queda escrito es la estructura, para
-- que cuando se construya la grilla no haya que inferir la semantica ni
-- migrar datos.
-- ---------------------------------------------------------------------
COMMENT ON COLUMN listas_precios.id_lista_base IS
  'Lista de la que hereda precios. Relacion permanente: un cambio en la base se refleja en las hijas, salvo en los productos que la hija sobreescriba con su propia fila.';
COMMENT ON COLUMN listas_precios.valor_um IS
  'Factor que se aplica sobre los precios heredados de la lista base.';

-- ---------------------------------------------------------------------
SELECT codigo, descripcion, clasificacion, valor_um, activo,
       (SELECT count(*) FROM listas_precios h WHERE h.id_lista_base = l.id_lista_precio) AS hijas
  FROM listas_precios l
 ORDER BY codigo;
