-- =====================================================================
-- Migracion 020 · Cuenta y caja de imputacion por comprobante
--
-- Agrega `id_cuenta` e `id_caja` a `comprobantes` para que cada
-- comprobante tenga asignada su cuenta y caja de destino/origen
-- (por omision: Basalto + Caja en pesos bancarizada para ARS, o
-- Basalto + Caja en USD para USD), editable desde el comprobante.
-- Al pasar a estado `pagado` un comprobante que mueve saldo, el sistema
-- genera automaticamente el movimiento financiero correspondiente.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/020-comprobantes-cuenta-y-caja-imputacion.sql db:/tmp/m20.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m20.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

ALTER TABLE comprobantes
  ADD COLUMN IF NOT EXISTS id_cuenta uuid REFERENCES cuentas (id_cuenta) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS id_caja   uuid REFERENCES cajas   (id_caja)   ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS comprobantes_id_cuenta_idx
  ON comprobantes (id_cuenta)
  WHERE id_cuenta IS NOT NULL;

CREATE INDEX IF NOT EXISTS comprobantes_id_caja_idx
  ON comprobantes (id_caja)
  WHERE id_caja IS NOT NULL;

-- Completar comprobantes existentes con la cuenta y caja por omision
UPDATE comprobantes
   SET id_cuenta = (SELECT id_cuenta FROM cuentas WHERE codigo = 'basalto' LIMIT 1)
 WHERE id_cuenta IS NULL;

UPDATE comprobantes
   SET id_caja = CASE
                   WHEN moneda = 'USD'
                   THEN (SELECT id_caja FROM cajas WHERE codigo = 'caja_usd' LIMIT 1)
                   ELSE (SELECT id_caja FROM cajas WHERE codigo = 'bancarizada_ars' LIMIT 1)
                 END
 WHERE id_caja IS NULL;

COMMENT ON COLUMN comprobantes.id_cuenta IS
  'Cuenta de imputacion por omision para el movimiento automatico al pagarse (default: Basalto).';
COMMENT ON COLUMN comprobantes.id_caja IS
  'Caja de imputacion por omision (default: bancarizada ARS o caja USD segun moneda del comprobante).';

COMMIT;
