-- =====================================================================
-- Migracion 002 · ABM de roles
--
-- Agrega a `roles` lo que necesita el alta/edicion/borrado desde el panel:
--   * es_del_sistema        marca los roles que no se borran ni se renombran
--   * fecha_creacion        auditoria
--   * fecha_actualizacion   + trigger, para el testigo de concurrencia
--   * descripcion NOT NULL  y hasta 200 caracteres
--   * CHECK sobre nombre    el patron que ya se asumia pero no estaba escrito
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/002-roles-abm.sql db:/tmp/m2.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m2.sql
-- =====================================================================

-- client_encoding explicito: psql toma el del entorno del contenedor y, si
-- ahi la locale no es UTF-8, interpreta este archivo UTF-8 como LATIN1.
SET client_encoding = 'UTF8';

SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- Columnas nuevas
-- ---------------------------------------------------------------------

-- `es_del_sistema` es un dato de la fila y no una lista en el codigo: asi un
-- rol nuevo se puede marcar sin desplegar, y la comprobacion del backend no
-- depende de que alguien se acuerde de actualizar una constante.
ALTER TABLE roles ADD COLUMN IF NOT EXISTS es_del_sistema boolean NOT NULL DEFAULT false;

ALTER TABLE roles ADD COLUMN IF NOT EXISTS fecha_creacion      timestamptz NOT NULL DEFAULT now();
ALTER TABLE roles ADD COLUMN IF NOT EXISTS fecha_actualizacion timestamptz NOT NULL DEFAULT now();

COMMENT ON COLUMN roles.es_del_sistema IS
  'Andamiaje del sistema: no se borra ni se renombra, pero sus permisos si se editan.';
COMMENT ON COLUMN roles.fecha_actualizacion IS
  'Testigo de concurrencia optimista del PATCH, igual que en tickets.';

-- ---------------------------------------------------------------------
-- descripcion: obligatoria y hasta 200
-- ---------------------------------------------------------------------
-- El alta de usuarios muestra este texto al lado de cada casilla de rol, asi
-- que un rol sin descripcion deja la pantalla con una casilla muda.
UPDATE roles SET descripcion = nombre WHERE descripcion IS NULL OR btrim(descripcion) = '';

ALTER TABLE roles ALTER COLUMN descripcion TYPE varchar(200);
ALTER TABLE roles ALTER COLUMN descripcion SET NOT NULL;

-- ---------------------------------------------------------------------
-- nombre: el patron que ya se asumia
-- ---------------------------------------------------------------------
-- El nombre viaja como clave en query params (`GET /usuarios?rol=`) y en
-- arrays JSON (`POST /usuarios`), asi que se restringe a un alfabeto que no
-- hay que escapar nunca. Los cuatro roles actuales ya cumplen.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'roles_nombre_chk'
       AND conrelid = 'basalto.roles'::regclass
  ) THEN
    ALTER TABLE roles
      ADD CONSTRAINT roles_nombre_chk CHECK (nombre ~ '^[a-z][a-z0-9_]{2,39}$');
  END IF;
END
$$;

-- Unicidad sin distinguir mayusculas: `roles_nombre_key` ya es UNIQUE, pero
-- sobre el texto exacto. El patron de arriba solo admite minusculas, asi que
-- hoy coinciden; el indice lo deja explicito y sobrevive a un cambio de patron.
CREATE UNIQUE INDEX IF NOT EXISTS roles_nombre_lower_uq ON roles (lower(nombre));

-- ---------------------------------------------------------------------
-- Trigger de fecha_actualizacion
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS roles_set_fecha_actualizacion ON roles;
CREATE TRIGGER roles_set_fecha_actualizacion
  BEFORE UPDATE ON roles
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

-- ---------------------------------------------------------------------
-- Los cuatro roles del seed son del sistema
-- ---------------------------------------------------------------------
UPDATE roles
   SET es_del_sistema = true
 WHERE nombre IN ('administrador', 'administrativo', 'agente', 'usuario_cliente')
   AND NOT es_del_sistema;

-- ---------------------------------------------------------------------
SELECT nombre, es_del_sistema, descripcion,
       (SELECT count(*) FROM usuarios_roles ur WHERE ur.id_rol = r.id_rol) AS usuarios
  FROM roles r
 ORDER BY nombre;
