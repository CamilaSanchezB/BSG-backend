-- =====================================================================
-- Migracion 023 · Tipo de incidencia (software/hardware) e impacto en activos
--
--   1. `tickets.tipo_incidencia`: diferencia tickets de `software` o `hardware`
--      (opcional / nullable para compatibilidad con tickets historicos).
--   2. `tickets.id_activo`: activo imputado al usuario dueno del ticket
--      cuando la incidencia es de `hardware`.
--   3. `activos_mantenimientos.id_ticket`: vincula el mantenimiento correctivo
--      generado automaticamente desde un ticket de hardware.
--
-- Idempotente: se puede aplicar varias veces.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS tipo_incidencia varchar(16)
    CHECK (tipo_incidencia IS NULL OR tipo_incidencia IN ('software', 'hardware'));

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS id_activo uuid
    REFERENCES activos (id_activo) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tickets_tipo_incidencia_idx ON tickets (tipo_incidencia);
CREATE INDEX IF NOT EXISTS tickets_activo_idx ON tickets (id_activo);

ALTER TABLE activos_mantenimientos
  ADD COLUMN IF NOT EXISTS id_ticket uuid
    REFERENCES tickets (id_ticket) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS activos_mantenimientos_ticket_idx ON activos_mantenimientos (id_ticket);

COMMIT;
