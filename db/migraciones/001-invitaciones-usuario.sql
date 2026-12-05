-- =====================================================================
-- Migracion 001 · tabla invitaciones_usuario
--
-- Necesaria para el alta de usuarios sin contrasena: el usuario se crea SIN
-- credencial usable y define su propia clave canjeando un token de un solo
-- uso. Asi la credencial nunca pasa por manos de quien dio el alta
-- (ISO 27001 A.5.17).
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/001-invitaciones-usuario.sql db:/tmp/m1.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m1.sql
--
-- Por que una migracion y no una edicion de db/schema.sql: schema.sql solo se
-- ejecuta en la primera creacion del volumen, asi que editarlo no cambia una
-- base que ya existe. Las bases nuevas se crean desde schema.sql y despues
-- aplican las migraciones en orden.
-- =====================================================================

-- client_encoding explicito: psql toma el del entorno del contenedor y, si
-- ahi la locale no es UTF-8, interpreta este archivo UTF-8 como LATIN1 y
-- guarda los acentos doble-codificados. Puesto aca viaja con el archivo y no
-- depende de como lo invoquen.
SET client_encoding = 'UTF8';

SET search_path TO basalto, public;

CREATE TABLE IF NOT EXISTS invitaciones_usuario (
  id_invitacion    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  id_usuario       uuid        NOT NULL,
  -- SHA-256 del token en hexadecimal. Se guarda el HASH, no el token: un
  -- token de invitacion es una credencial de pleno derecho y uno guardado en
  -- claro permite tomar la cuenta si se filtra la base.
  --
  -- SHA-256 y no Argon2 a proposito: el token tiene 256 bits de entropia
  -- generados por el servidor, asi que no hay nada que ralentizar. El costo
  -- de Argon2 existe para proteger secretos de baja entropia elegidos por
  -- personas.
  token_hash       char(64)    NOT NULL UNIQUE,
  fecha_expiracion timestamptz NOT NULL,
  fecha_uso        timestamptz,
  -- Quien emitio la invitacion, para la pista de auditoria (A.8.15).
  id_emisor        uuid,
  fecha_creacion   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invitaciones_usuario_fk FOREIGN KEY (id_usuario)
    REFERENCES usuarios (id_usuario) ON DELETE CASCADE,
  CONSTRAINT invitaciones_emisor_fk FOREIGN KEY (id_emisor)
    REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  CONSTRAINT invitaciones_token_chk      CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT invitaciones_expiracion_chk CHECK (fecha_expiracion > fecha_creacion),
  CONSTRAINT invitaciones_uso_chk        CHECK (fecha_uso IS NULL OR fecha_uso >= fecha_creacion)
);

CREATE INDEX IF NOT EXISTS invitaciones_usuario_idx ON invitaciones_usuario (id_usuario);
CREATE INDEX IF NOT EXISTS invitaciones_emisor_idx  ON invitaciones_usuario (id_emisor);

-- Una sola invitacion sin usar por usuario: reenviar obliga a invalidar la
-- anterior en lugar de dejar varios enlaces vivos a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS invitaciones_vigente_uq
  ON invitaciones_usuario (id_usuario) WHERE fecha_uso IS NULL;

COMMENT ON TABLE invitaciones_usuario IS
  'Invitaciones de un solo uso para que un usuario nuevo defina su contrasena.';
COMMENT ON COLUMN invitaciones_usuario.token_hash IS
  'SHA-256 hex del token. El token en claro no se guarda en ningun lado.';
