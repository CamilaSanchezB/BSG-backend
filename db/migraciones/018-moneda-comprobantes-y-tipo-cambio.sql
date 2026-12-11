-- =====================================================================
-- Migracion 018 · Moneda en comprobantes y calendario de tipo de cambio
--
-- Dos cosas:
--   1. `comprobantes.moneda`: agrega columna `moneda` ('ARS' | 'USD',
--      por omision 'ARS') para emitir y registrar comprobantes en pesos
--      o en dolares.
--   2. `tipos_cambio`: tabla diaria (calendario) para setear el tipo de
--      cambio USD -> ARS por fecha, con historial y consulta por mes.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/018-moneda-comprobantes-y-tipo-cambio.sql db:/tmp/m18.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m18.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

-- ---------------------------------------------------------------------
-- 1) Moneda en comprobantes
-- ---------------------------------------------------------------------
ALTER TABLE comprobantes
  ADD COLUMN IF NOT EXISTS moneda varchar(3) NOT NULL DEFAULT 'ARS';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'comprobantes_moneda_chk'
       AND conrelid = 'basalto.comprobantes'::regclass
  ) THEN
    ALTER TABLE comprobantes
      ADD CONSTRAINT comprobantes_moneda_chk
      CHECK (moneda IN ('ARS', 'USD'));
  END IF;
END
$$;

COMMENT ON COLUMN comprobantes.moneda IS
  'Moneda del comprobante: ARS (pesos argentinos) o USD (dolares estadounidenses).';

-- ---------------------------------------------------------------------
-- 2) Tabla diaria de tipo de cambio (calendario)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tipos_cambio (
  fecha               date          NOT NULL,
  moneda_origen       varchar(3)    NOT NULL DEFAULT 'USD' CHECK (moneda_origen IN ('USD')),
  moneda_destino      varchar(3)    NOT NULL DEFAULT 'ARS' CHECK (moneda_destino IN ('ARS')),
  valor               numeric(14,2) NOT NULL CHECK (valor > 0),
  observaciones       varchar(200),
  fecha_creacion      timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (fecha, moneda_origen, moneda_destino)
);

CREATE INDEX IF NOT EXISTS tipos_cambio_fecha_desc_idx
  ON tipos_cambio (moneda_origen, moneda_destino, fecha DESC);

DROP TRIGGER IF EXISTS tipos_cambio_set_fecha_actualizacion ON tipos_cambio;
CREATE TRIGGER tipos_cambio_set_fecha_actualizacion
  BEFORE UPDATE ON tipos_cambio
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

COMMENT ON TABLE tipos_cambio IS
  'Cotizacion diaria (calendario) del tipo de cambio USD -> ARS para valuacion y registro de movimientos.';

COMMIT;
