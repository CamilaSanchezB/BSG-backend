-- =====================================================================
-- Migracion 019 · Fecha de vencimiento, plazo configurable por tipo y
--                 estado de seguimiento en comprobantes
--
-- Dos cosas:
--   1. `tipos_comprobantes.plazo_vencimiento_dias`: plazo default en dias
--      (editable desde /configuracion) para calcular automaticamente la
--      fecha de vencimiento al crear un comprobante de ese tipo.
--   2. `comprobantes.fecha_vencimiento` (date, nullable) y
--      `comprobantes.estado` (varchar(25), default 'nuevo'):
--      borrador | nuevo | enviado | aceptado | rechazado |
--      parcialmente_pagado | pagado | vencido | anulado.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/019-vencimiento-y-estado-comprobantes.sql db:/tmp/m19.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m19.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

-- ---------------------------------------------------------------------
-- 1) Plazo de vencimiento por omision en tipos_comprobantes
-- ---------------------------------------------------------------------
ALTER TABLE tipos_comprobantes
  ADD COLUMN IF NOT EXISTS plazo_vencimiento_dias integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'tipos_comprobantes_plazo_vencimiento_chk'
       AND conrelid = 'basalto.tipos_comprobantes'::regclass
  ) THEN
    ALTER TABLE tipos_comprobantes
      ADD CONSTRAINT tipos_comprobantes_plazo_vencimiento_chk
      CHECK (plazo_vencimiento_dias IS NULL OR (plazo_vencimiento_dias >= 0 AND plazo_vencimiento_dias <= 3650));
  END IF;
END
$$;

-- Valores iniciales razonables si todavia estan en NULL
UPDATE tipos_comprobantes
   SET plazo_vencimiento_dias = 15
 WHERE tipo = 'PPTO' AND plazo_vencimiento_dias IS NULL;

UPDATE tipos_comprobantes
   SET plazo_vencimiento_dias = 30
 WHERE tipo IN ('FC', 'FCE', 'ND') AND plazo_vencimiento_dias IS NULL;

COMMENT ON COLUMN tipos_comprobantes.plazo_vencimiento_dias IS
  'Plazo por omision en dias corridos desde la fecha de emision para proponer la fecha de vencimiento.';

-- ---------------------------------------------------------------------
-- 2) Fecha de vencimiento y estado de seguimiento en comprobantes
-- ---------------------------------------------------------------------
ALTER TABLE comprobantes
  ADD COLUMN IF NOT EXISTS fecha_vencimiento date,
  ADD COLUMN IF NOT EXISTS estado varchar(25) NOT NULL DEFAULT 'nuevo';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'comprobantes_estado_chk'
       AND conrelid = 'basalto.comprobantes'::regclass
  ) THEN
    ALTER TABLE comprobantes
      ADD CONSTRAINT comprobantes_estado_chk
      CHECK (
        estado IN (
          'borrador',
          'nuevo',
          'enviado',
          'aceptado',
          'rechazado',
          'parcialmente_pagado',
          'pagado',
          'vencido',
          'anulado'
        )
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS comprobantes_estado_idx
  ON comprobantes (estado);

CREATE INDEX IF NOT EXISTS comprobantes_fecha_vencimiento_idx
  ON comprobantes (fecha_vencimiento)
  WHERE fecha_vencimiento IS NOT NULL;

COMMENT ON COLUMN comprobantes.fecha_vencimiento IS
  'Fecha de vencimiento del comprobante o validez del presupuesto (nullable).';
COMMENT ON COLUMN comprobantes.estado IS
  'Estado de seguimiento: borrador, nuevo, enviado, aceptado/rechazado (PPTO), parcialmente_pagado, pagado, vencido, anulado.';

COMMIT;
