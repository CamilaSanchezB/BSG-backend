-- =====================================================================
-- Migracion 006 · descuento por renglon, y el de cabecera pasa a aplicarse
--
-- Decision de negocio (tomada por la usuaria eligiendo entre "que baje el
-- importe" y "solo registrado", con el ejemplo numerico delante): los dos
-- descuentos BAJAN el importe. Eso cierra la pregunta que el contrato tenia
-- abierta sobre `comprobantes.porcentaje_dto`, que hasta hoy quedaba afuera
-- de la cuenta y se documentaba como informativo.
--
-- Lo que cambia y lo que no:
--
--   * `detalle_comprobantes.total_sin_iva` se RENOMBRA a `importe_lista`.
--     El renglon ahora guarda el importe antes del descuento, y el neto es
--     una columna generada. Dejarle el nombre viejo seria lo peor de los dos
--     mundos: `comprobantes.total_sin_iva` (cabecera) pasa a significar "neto
--     de todos los descuentos" y `detalle_comprobantes.total_sin_iva` habria
--     significado "bruto antes del descuento" — el mismo nombre con
--     significados opuestos en dos tablas que se suman una contra la otra.
--     El panel justamente compara la cabecera contra la suma del detalle, asi
--     que ese nombre compartido era un error de plata esperando a que alguien
--     cargue el primer descuento.
--
--   * `total_iva` del renglon se recalcula sobre el NETO, no sobre el bruto.
--     Hay que tirarla y volver a crearla: no se puede cambiar la expresion de
--     una columna generada con un ALTER.
--
--   * La subexpresion del neto va REPETIDA dentro de `total_iva` porque
--     PostgreSQL no admite que una columna generada referencie otra generada
--     ("A generated column cannot reference another generated column").
--     Verificado contra esta misma base, no es una suposicion.
--
--   * `comprobantes.total` NO se toca. Sigue siendo
--     `total_sin_iva + total_iva`, y con el descuento ya metido en
--     `total_sin_iva` pasa a ser correcta sin migrarla. Lo que estaba
--     incompleto no era la columna sino la suma que la alimenta.
--
-- NINGUNA FILA CAMBIA DE VALOR. Todas las existentes quedan con
-- `porcentaje_dto = 0`, asi que `neto = importe_lista` y `total_iva` da lo
-- mismo que antes. Verificado antes de escribir esto.
--
-- El prorrateo del descuento de cabecera POR ALICUOTA no vive en la base
-- sino en la capa de datos, al insertar: la cabecera guarda el resultado.
-- Ver `comprobantesRepository.crear` y el contrato.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/006-descuento-por-renglon.sql db:/tmp/m6.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m6.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1. El bruto pasa a llamarse por lo que es
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'basalto'
                AND table_name   = 'detalle_comprobantes'
                AND column_name  = 'total_sin_iva')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'basalto'
                        AND table_name   = 'detalle_comprobantes'
                        AND column_name  = 'importe_lista')
  THEN
    ALTER TABLE detalle_comprobantes RENAME COLUMN total_sin_iva TO importe_lista;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 2. El descuento de linea
-- ---------------------------------------------------------------------
ALTER TABLE detalle_comprobantes
  ADD COLUMN IF NOT EXISTS porcentaje_dto numeric(5,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dc_porcentaje_dto_chk') THEN
    ALTER TABLE detalle_comprobantes
      ADD CONSTRAINT dc_porcentaje_dto_chk
      CHECK (porcentaje_dto >= 0 AND porcentaje_dto <= 100);
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 3. El neto del renglon, generado
-- ---------------------------------------------------------------------
ALTER TABLE detalle_comprobantes
  ADD COLUMN IF NOT EXISTS neto numeric(14,2)
  GENERATED ALWAYS AS (round(importe_lista * (100 - porcentaje_dto) / 100, 2)) STORED;

-- ---------------------------------------------------------------------
-- 4. El IVA del renglon, sobre el neto
--
-- Se tira y se vuelve a crear porque no hay ALTER que cambie la expresion de
-- una generada. No se pierde nada: es derivada.
--
-- El `DROP` va condicionado a que la expresion sea la vieja, para que
-- re-aplicar la migracion no recalcule toda la tabla al vicio.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  expresion text;
BEGIN
  SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO expresion
    FROM pg_attribute a
    JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE a.attrelid = 'basalto.detalle_comprobantes'::regclass
     AND a.attname  = 'total_iva';

  IF expresion IS NULL OR expresion NOT LIKE '%porcentaje_dto%' THEN
    ALTER TABLE detalle_comprobantes DROP COLUMN IF EXISTS total_iva;
    ALTER TABLE detalle_comprobantes
      ADD COLUMN total_iva numeric(14,2)
      GENERATED ALWAYS AS (
        round(round(importe_lista * (100 - porcentaje_dto) / 100, 2) * porcentaje_iva / 100, 2)
      ) STORED;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Que diga cada columna
-- ---------------------------------------------------------------------
COMMENT ON COLUMN detalle_comprobantes.importe_lista IS
  'Importe del renglon ENTERO antes del descuento de linea (no es el unitario: el unitario se deriva dividiendo por cantidad).';
COMMENT ON COLUMN detalle_comprobantes.porcentaje_dto IS
  'Descuento de linea. Baja el importe: el neto y el IVA se calculan con el ya aplicado.';
COMMENT ON COLUMN detalle_comprobantes.neto IS
  'Columna calculada: round(importe_lista * (100 - porcentaje_dto) / 100, 2).';
COMMENT ON COLUMN detalle_comprobantes.total_iva IS
  'Columna calculada sobre el NETO del renglon, ANTES del descuento de cabecera. Informativo: el IVA que vale es el de la cabecera, calculado por alicuota despues de ese descuento. Sumar esta columna no lo reproduce, y con descuento de cabecera la diferencia es proporcional a el, no de un centavo.';
COMMENT ON COLUMN comprobantes.porcentaje_dto IS
  'Descuento de cabecera. Baja el importe: se prorratea por alicuota de IVA sobre la suma de los netos de renglon, y el resultado ya viene aplicado en total_sin_iva y total_iva.';
COMMENT ON COLUMN comprobantes.total_sin_iva IS
  'Suma de las bases imponibles por alicuota, con los dos descuentos (de linea y de cabecera) YA aplicados.';

-- ---------------------------------------------------------------------
-- Verificacion: ninguna fila existente cambio de valor.
-- Con porcentaje_dto = 0, el neto tiene que ser igual al bruto.
-- ---------------------------------------------------------------------
SELECT count(*)                                          AS renglones,
       count(*) FILTER (WHERE porcentaje_dto = 0)         AS sin_descuento,
       count(*) FILTER (WHERE neto <> importe_lista)      AS neto_distinto_del_bruto,
       count(*) FILTER (WHERE total_iva
                              <> round(neto * porcentaje_iva / 100, 2)) AS iva_incoherente
  FROM detalle_comprobantes;
