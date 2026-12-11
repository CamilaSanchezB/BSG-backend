-- =====================================================================
-- Migracion 022 · Adjuntos de compra y garantia en activos
--
-- Agrega la columna `categoria` a `activos_archivos` para distinguir
-- fotos del activo de comprobantes/certificados de compra y garantia.
-- Idempotente.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

ALTER TABLE activos_archivos
  ADD COLUMN IF NOT EXISTS categoria varchar(24) NOT NULL DEFAULT 'foto';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'activos_archivos_categoria_chk'
  ) THEN
    ALTER TABLE activos_archivos
      ADD CONSTRAINT activos_archivos_categoria_chk
      CHECK (categoria IN ('foto', 'compra_garantia', 'general'));
  END IF;
END $$;

COMMIT;
