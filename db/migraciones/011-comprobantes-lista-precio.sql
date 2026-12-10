-- =====================================================================
-- Migracion 011 · lista de precios en comprobantes
--
-- Permite registrar que lista de precios se utilizo al cargar un
-- comprobante (cliente o proveedor). Nullable para no romper comprobantes
-- existentes ni altas manuales sin lista.
--
-- Idempotente: se puede aplicar varias veces.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

ALTER TABLE comprobantes
  ADD COLUMN IF NOT EXISTS id_lista_precio uuid
  REFERENCES listas_precios(id_lista_precio) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS comprobantes_lista_precio_idx
  ON comprobantes (id_lista_precio)
  WHERE id_lista_precio IS NOT NULL;

COMMENT ON COLUMN comprobantes.id_lista_precio IS
  'Lista de precios utilizada al emitir o registrar el comprobante (por defecto la asignada al partner). NULL si se cargo sin lista.';
