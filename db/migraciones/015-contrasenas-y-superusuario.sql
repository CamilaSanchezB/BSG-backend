-- =====================================================================
-- Migracion 015 · contrasena cifrada para superusuario y rol superusuario
--
-- Dos cosas:
--   1. Columna `usuarios.contrasena_cifrada`: copia cifrada reversible
--      (AES-256-GCM) de la contrasena para que el rol `superusuario` pueda
--      visualizarla bajo demanda. `contrasena_hash` (Argon2id) sigue siendo
--      la credencial usada en el login.
--   2. Rol del sistema `superusuario`: separado de `administrador`, con
--      acceso total al sistema y facultad exclusiva de visualizar contrasenas.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/015-contrasenas-y-superusuario.sql db:/tmp/m15.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m15.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- 1) Columna contrasena_cifrada en usuarios
-- ---------------------------------------------------------------------
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS contrasena_cifrada text;

COMMENT ON COLUMN usuarios.contrasena_cifrada IS
  'Copia cifrada con AES-256-GCM para visualizacion exclusiva del rol superusuario. NULL en cuentas previas a esta migracion o con invitacion pendiente.';

-- ---------------------------------------------------------------------
-- 2) Rol del sistema: superusuario
-- ---------------------------------------------------------------------
INSERT INTO roles (nombre, descripcion, es_del_sistema)
VALUES (
  'superusuario',
  'Acceso total al sistema y visualizacion de contrasenas',
  true
)
ON CONFLICT (nombre) DO UPDATE
  SET es_del_sistema = true;

-- Conceder lectura y escritura sobre todos los permisos existentes
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol, p.id_permiso, true, true
  FROM roles r
  CROSS JOIN permisos p
 WHERE r.nombre = 'superusuario'
ON CONFLICT (id_rol, id_permiso) DO NOTHING;
