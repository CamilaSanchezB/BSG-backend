-- =====================================================================
-- Migracion 016 · ABM de tipos de partners con campos dinamicos JSON,
--                 detalle dinamico en partners y facturacion recurrente
--
-- Tres cosas:
--   1. `tipos_partners`: agrega `esquema_campos` (jsonb),
--      `genera_factura_recurrente` (boolean), timestamps y trigger.
--      Siembra ejemplos listos para usar (`abonado` y `posible_cliente`).
--   2. `partners`: agrega `detalle` (jsonb), `proxima_facturacion` (date)
--      y `ultima_facturacion` (date).
--   3. `facturacion_recurrente_log`: garantiza idempotencia (un unico
--      comprobante automatico por partner y fecha de periodo).
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/016-partners-tipos-dinamicos-y-facturacion.sql db:/tmp/m16.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m16.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1) Extensiones en tipos_partners
-- ---------------------------------------------------------------------
ALTER TABLE tipos_partners
  ADD COLUMN IF NOT EXISTS esquema_campos jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS genera_factura_recurrente boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fecha_creacion timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS fecha_actualizacion timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'tipos_partners_esquema_array_chk'
       AND conrelid = 'basalto.tipos_partners'::regclass
  ) THEN
    ALTER TABLE tipos_partners
      ADD CONSTRAINT tipos_partners_esquema_array_chk
      CHECK (jsonb_typeof(esquema_campos) = 'array');
  END IF;
END
$$;

DROP TRIGGER IF EXISTS tipos_partners_set_fecha_actualizacion ON tipos_partners;
CREATE TRIGGER tipos_partners_set_fecha_actualizacion
  BEFORE UPDATE ON tipos_partners
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

COMMENT ON COLUMN tipos_partners.esquema_campos IS
  'Definicion dinamica (JSON array) de los campos de detalle propios de este tipo de partner.';
COMMENT ON COLUMN tipos_partners.genera_factura_recurrente IS
  'Si true, los partners activos de este tipo generan facturas (FC) recurrentes segun frecuencia, fecha de inicio y servicios suscriptos.';

-- Semilla de tipos de ejemplo con campos dinamicos
INSERT INTO tipos_partners (codigo, descripcion, activo, genera_factura_recurrente, esquema_campos)
VALUES (
  'abonado',
  'Abonado',
  true,
  true,
  '[
    {"clave":"frecuencia","etiqueta":"Frecuencia de facturacion","tipo":"frecuencia","requerido":true},
    {"clave":"fecha_inicio_servicio","etiqueta":"Fecha de inicio del servicio","tipo":"fecha","requerido":true},
    {"clave":"servicios_suscriptos","etiqueta":"Servicios suscriptos","tipo":"servicios","requerido":true}
  ]'::jsonb
)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO tipos_partners (codigo, descripcion, activo, genera_factura_recurrente, esquema_campos)
VALUES (
  'posible_cliente',
  'Posible cliente',
  true,
  false,
  '[
    {"clave":"fuente_contacto","etiqueta":"Fuente de contacto","tipo":"texto","requerido":false},
    {"clave":"interes_principal","etiqueta":"Interes principal","tipo":"texto","requerido":false},
    {"clave":"fecha_proximo_seguimiento","etiqueta":"Proximo seguimiento","tipo":"fecha","requerido":false}
  ]'::jsonb
)
ON CONFLICT (codigo) DO NOTHING;

-- ---------------------------------------------------------------------
-- 2) Detalle dinamico y fechas de facturacion recurrente en partners
-- ---------------------------------------------------------------------
ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS detalle jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS proxima_facturacion date,
  ADD COLUMN IF NOT EXISTS ultima_facturacion date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'partners_detalle_objeto_chk'
       AND conrelid = 'basalto.partners'::regclass
  ) THEN
    ALTER TABLE partners
      ADD CONSTRAINT partners_detalle_objeto_chk
      CHECK (jsonb_typeof(detalle) = 'object');
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS partners_proxima_facturacion_idx
  ON partners (proxima_facturacion)
  WHERE activo AND proxima_facturacion IS NOT NULL;

COMMENT ON COLUMN partners.detalle IS
  'Valores dinamicos del partner segun el esquema_campos de su tipo de partner.';
COMMENT ON COLUMN partners.proxima_facturacion IS
  'Proxima fecha programada para emitir factura recurrente automatica.';
COMMENT ON COLUMN partners.ultima_facturacion IS
  'Ultima fecha de periodo facturada automaticamente.';

-- ---------------------------------------------------------------------
-- 3) Registro idempotente de facturacion recurrente
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facturacion_recurrente_log (
  id_log           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  id_partner       uuid        NOT NULL REFERENCES partners (id_partner) ON DELETE CASCADE,
  id_comprobante   uuid        NOT NULL REFERENCES comprobantes (id_comprobante) ON DELETE RESTRICT,
  periodo_fecha    date        NOT NULL,
  fecha_generacion timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT facturacion_recurrente_periodo_uq UNIQUE (id_partner, periodo_fecha)
);

CREATE INDEX IF NOT EXISTS facturacion_recurrente_partner_idx
  ON facturacion_recurrente_log (id_partner);

COMMENT ON TABLE facturacion_recurrente_log IS
  'Registro de facturas generadas automaticamente por abonos; impide duplicar un mismo periodo.';
