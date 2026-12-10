-- =====================================================================
-- Migracion 014 · catalogo de areas para tickets y area predeterminada
--                 en usuarios de clientes
--
-- Tres cosas:
--   1. Tabla `areas`: catalogo administrable de areas (alta/baja/edicion)
--   2. `tickets.id_area`: FK opcional a `areas` (los tickets existentes
--      quedan sin area)
--   3. `usuarios.id_area_predeterminada`: FK opcional a `areas` para
--      preseleccionar el area al crear tickets desde un usuario de cliente
--      (pudiendo elegir otra area al cargar el ticket)
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/014-areas-tickets.sql db:/tmp/m14.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m14.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1) Catalogo de areas
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS areas (
  id_area             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              varchar(80) NOT NULL,
  descripcion         varchar(200),
  orden               smallint    NOT NULL DEFAULT 0,
  activo              boolean     NOT NULL DEFAULT true,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT areas_nombre_chk CHECK (btrim(nombre) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS areas_nombre_uq ON areas (lower(nombre));

DROP TRIGGER IF EXISTS areas_set_fecha_actualizacion ON areas;
CREATE TRIGGER areas_set_fecha_actualizacion
  BEFORE UPDATE ON areas
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

COMMENT ON TABLE areas IS 'Catalogo administrable de areas para clasificar tickets y preseleccionar en usuarios de cliente.';

-- ---------------------------------------------------------------------
-- 2) Area opcional en tickets
-- ---------------------------------------------------------------------
ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS id_area uuid REFERENCES areas (id_area) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS tickets_id_area_idx ON tickets (id_area);

COMMENT ON COLUMN tickets.id_area IS 'Area opcional a la que corresponde el ticket.';

-- ---------------------------------------------------------------------
-- 3) Area predeterminada opcional en usuarios (usuarios de cliente)
-- ---------------------------------------------------------------------
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS id_area_predeterminada uuid REFERENCES areas (id_area) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS usuarios_id_area_predeterminada_idx ON usuarios (id_area_predeterminada);

COMMENT ON COLUMN usuarios.id_area_predeterminada IS 'Area predeterminada para usuarios de cliente al cargar tickets (opcional; el usuario puede elegir otra).';
