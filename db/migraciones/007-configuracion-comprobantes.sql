-- =====================================================================
-- Migracion 007 · configuracion por tipo de comprobante y series de numeracion
--
-- Lo que la usuaria pidio: una pantalla de Configuracion para setear la
-- numeracion y los valores por omision de cada tipo. Eso obliga a que esos
-- valores vivan en la base y no en el panel: si cada navegador guardara los
-- suyos, dos personas verian defaults distintos, y la numeracion la asigna el
-- servidor, no el cliente.
--
-- Dos tablas, porque son dos cosas distintas:
--
--   * `tipos_comprobantes`  — una fila por valor del enum `tipo_comprobante`.
--     Como se comporta ese tipo: que letra propone, si esa letra es fija, que
--     punto de venta y que IVA propone, si lo numera el sistema, y que le hace
--     al saldo del partner.
--
--   * `series_comprobantes` — una fila por (tipo, letra, punto de venta), con
--     el proximo numero a asignar. Reemplaza al `max(numero) + 1` que la API
--     calculaba al vuelo.
--
-- POR QUE UNA TABLA DE SERIES Y NO SEGUIR CON max + 1. La usuaria pidio poder
-- fijar desde donde arranca cada serie: "mis facturas C arrancan en 1500
-- porque vengo de otro sistema". Con `max + 1` eso es inexpresable cuando la
-- serie esta vacia —no hay maximo del que partir— y para abrir un punto de
-- venta nuevo en un numero que no sea el 1 habria que cargar un comprobante
-- falso.
--
-- Efecto secundario que conviene saber: con la fila de la serie existiendo, el
-- lock de aviso que usaba la asignacion deja de hacer falta. El problema que
-- resolvia era el fantasma —dos transacciones leyendo el mismo maximo porque
-- la fila nueva de la otra no estaba en su barrido—, y eso desaparece cuando
-- hay una fila concreta que bloquear: un `UPDATE ... RETURNING` sobre ella
-- serializa solo, y si la transaccion aborta el numero no se consume. La API
-- pasa a usar eso.
--
-- `TIPOS_QUE_NUMERA_EL_SISTEMA`, la constante del backend, se ELIMINA. No
-- puede convivir con `lo_numera_el_sistema`: si se quedara, alguien cambia la
-- tabla, el panel deja de pedir el numero y el servidor sigue exigiendolo.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/007-configuracion-comprobantes.sql db:/tmp/m7.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m7.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1. Que le hace el comprobante al saldo del partner
--
-- Enum y no booleano: "neutro" existe de verdad (un presupuesto no mueve
-- saldo), asi que un `es_credito` dejaria el tercer caso sin representar.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'signo_comprobante') THEN
    CREATE TYPE signo_comprobante AS ENUM ('suma', 'resta', 'neutro');
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 2. Configuracion por tipo
--
-- La PK es el enum. No se agrega un uuid: el valor del enum ya identifica la
-- fila, es estable, y es lo que viaja en la ruta `/tipos/:tipo`.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tipos_comprobantes (
  tipo                        tipo_comprobante PRIMARY KEY,
  descripcion                 character varying(60) NOT NULL,
  orden                       smallint DEFAULT 0 NOT NULL,
  activo                      boolean DEFAULT true NOT NULL,
  /* Letra que el alta propone. NULL = sin propuesta, la elige la persona. */
  letra_por_omision           letra_comprobante,
  /* La letra no se puede cambiar en el alta. Exige tener una propuesta. */
  letra_fija                  boolean DEFAULT false NOT NULL,
  punto_venta_por_omision     character varying(5),
  porcentaje_iva_por_omision  numeric(5,2),
  /* Si el alta puede omitir el numero y lo asigna el servidor. */
  lo_numera_el_sistema        boolean DEFAULT false NOT NULL,
  signo                       signo_comprobante NOT NULL,
  fecha_creacion              timestamp with time zone DEFAULT now() NOT NULL,
  fecha_actualizacion         timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT tc_descripcion_chk CHECK (btrim(descripcion::text) <> ''),
  CONSTRAINT tc_punto_venta_chk
    CHECK (punto_venta_por_omision IS NULL
           OR punto_venta_por_omision::text ~ '^[0-9]{1,5}$'),
  CONSTRAINT tc_iva_chk
    CHECK (porcentaje_iva_por_omision IS NULL
           OR (porcentaje_iva_por_omision >= 0 AND porcentaje_iva_por_omision <= 100)),
  /* Fijar la letra sin decir a cual es una configuracion que no significa
     nada, y el alta no sabria que hacer con ella. */
  CONSTRAINT tc_letra_fija_chk
    CHECK (NOT letra_fija OR letra_por_omision IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- 3. Series de numeracion
--
-- `proximo_numero` admite llegar a 100000000 para poder REPRESENTAR una serie
-- agotada: si el tope fuera 99999999, asignar el ultimo numero valido dejaria
-- la fila sin poder incrementarse y el UPDATE fallaria contra el CHECK con un
-- error de base crudo. Asignar se niega antes, con 409.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS series_comprobantes (
  id_serie_comprobante uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tipo                 tipo_comprobante NOT NULL,
  letra                letra_comprobante NOT NULL,
  punto_venta          character varying(5) NOT NULL,
  proximo_numero       bigint DEFAULT 1 NOT NULL,
  activa               boolean DEFAULT true NOT NULL,
  fecha_creacion       timestamp with time zone DEFAULT now() NOT NULL,
  fecha_actualizacion  timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT sc_punto_venta_chk CHECK (punto_venta::text ~ '^[0-9]{1,5}$'),
  CONSTRAINT sc_proximo_numero_chk
    CHECK (proximo_numero >= 1 AND proximo_numero <= 100000000)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'series_comprobantes_uq') THEN
    ALTER TABLE series_comprobantes
      ADD CONSTRAINT series_comprobantes_uq UNIQUE (tipo, letra, punto_venta);
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- 4. Los triggers de fecha_actualizacion, como el resto de las tablas
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS tipos_comprobantes_set_fecha_actualizacion ON tipos_comprobantes;
CREATE TRIGGER tipos_comprobantes_set_fecha_actualizacion
  BEFORE UPDATE ON tipos_comprobantes
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

DROP TRIGGER IF EXISTS series_comprobantes_set_fecha_actualizacion ON series_comprobantes;
CREATE TRIGGER series_comprobantes_set_fecha_actualizacion
  BEFORE UPDATE ON series_comprobantes
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

-- ---------------------------------------------------------------------
-- 5. Las nueve filas, con los valores que el panel usa hoy
--
-- `ON CONFLICT DO NOTHING` y no DO UPDATE: una vez que la pantalla existe,
-- estos valores son configuracion de la usuaria y re-aplicar la migracion no
-- tiene que pisarle lo que eligio.
-- ---------------------------------------------------------------------
INSERT INTO tipos_comprobantes
       (tipo, descripcion, orden, letra_por_omision, letra_fija,
        punto_venta_por_omision, porcentaje_iva_por_omision,
        lo_numera_el_sistema, signo)
VALUES
  ('PPTO', 'Presupuesto',           10, 'X',  true,  '00000', 21.00, true,  'neutro'),
  ('R',    'Remito',                20, NULL, false, NULL,    21.00, false, 'suma'),
  ('FC',   'Factura',               30, 'C',  false, NULL,    21.00, false, 'suma'),
  ('FCE',  'Factura de exportacion',40, NULL, false, NULL,    21.00, false, 'suma'),
  ('NC',   'Nota de credito',       50, NULL, false, NULL,    21.00, false, 'resta'),
  ('NCE',  'Nota de credito de exportacion', 60, NULL, false, NULL, 21.00, false, 'resta'),
  ('ND',   'Nota de debito',        70, NULL, false, NULL,    21.00, false, 'suma'),
  ('RC',   'Recibo',                80, NULL, false, NULL,    21.00, false, 'suma'),
  ('OP',   'Orden de pago',         90, NULL, false, NULL,    21.00, false, 'resta')
ON CONFLICT (tipo) DO NOTHING;

-- ---------------------------------------------------------------------
-- 6. Sembrar las series que ya tienen comprobantes emitidos
--
-- CRITICO. Sin esto, la primera alta despues de migrar arranca la serie en 1
-- y REPITE un numero ya emitido, que el indice unico rechaza con un 409 que
-- nadie entiende. El proximo numero de cada serie existente es el mayor
-- emitido mas uno.
--
-- Las series sin comprobantes no se siembran: se crean solas en el primer
-- alta. Nadie tiene que "abrir" una serie antes de facturar.
-- ---------------------------------------------------------------------
INSERT INTO series_comprobantes (tipo, letra, punto_venta, proximo_numero)
SELECT c.tipo, c.letra, c.punto_venta, max(c.numero::bigint) + 1
  FROM comprobantes c
 GROUP BY c.tipo, c.letra, c.punto_venta
ON CONFLICT (tipo, letra, punto_venta) DO NOTHING;

-- ---------------------------------------------------------------------
-- 7. Que diga cada cosa
-- ---------------------------------------------------------------------
COMMENT ON TABLE tipos_comprobantes IS
  'Configuracion por tipo de comprobante: valores por omision del alta y comportamiento. Editable desde Configuracion.';
COMMENT ON COLUMN tipos_comprobantes.letra_fija IS
  'La letra no se puede cambiar en el alta. Exige letra_por_omision no nula.';
COMMENT ON COLUMN tipos_comprobantes.lo_numera_el_sistema IS
  'El alta puede omitir el numero y lo asigna el servidor desde series_comprobantes.';
COMMENT ON COLUMN tipos_comprobantes.signo IS
  'Que le hace al saldo del partner: suma, resta o neutro. Dato, no preferencia: no se edita.';
COMMENT ON TABLE series_comprobantes IS
  'Una fila por (tipo, letra, punto de venta) con el proximo numero a asignar. Se crea sola en el primer alta de la serie.';
COMMENT ON COLUMN series_comprobantes.proximo_numero IS
  'Numero que se va a asignar en la proxima alta. Admite 100000000 para representar una serie agotada; asignar se niega antes.';

-- ---------------------------------------------------------------------
-- Verificacion
-- ---------------------------------------------------------------------
SELECT tipo, descripcion, letra_por_omision, letra_fija,
       punto_venta_por_omision, lo_numera_el_sistema, signo
  FROM tipos_comprobantes ORDER BY orden;

SELECT s.tipo, s.letra, s.punto_venta, s.proximo_numero,
       (SELECT max(c.numero) FROM comprobantes c
         WHERE c.tipo = s.tipo AND c.letra = s.letra
           AND c.punto_venta = s.punto_venta) AS ultimo_emitido
  FROM series_comprobantes s
 ORDER BY s.tipo, s.letra, s.punto_venta;
