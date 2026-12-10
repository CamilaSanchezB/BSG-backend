-- =====================================================================
-- Migracion 013 · roles y permisos para usuarios de clientes
--
-- Separa el alcance de los usuarios de clientes en tres capacidades
-- combinables (asignables como roles predefinidos o desde /roles):
--
--   1. `tickets`          -> ver y crear SOLO sus propios tickets
--                            (`t.id_usuario_cliente = vinculo del usuario`).
--   2. `tickets_cliente`  -> ver TODOS los tickets del cliente asignado
--                            (`t.id_cliente = ANY(partnersHabilitados)`).
--   3. `comprobantes`     -> ver los comprobantes asociados a su cliente
--                            (`c.id_partner = ANY(partnersHabilitados)`).
--
-- Roles de sistema para usuarios de clientes:
--   * `usuario_cliente`       (ya existente): solo sus propios tickets
--                             (`tickets` R/W + `archivos` R/W).
--   * `cliente_todos_tickets`: todos los tickets del cliente asignado
--                             (`tickets` R/W + `tickets_cliente` R + `archivos` R/W).
--   * `cliente_comprobantes`:  comprobantes de su cliente
--                             (`comprobantes` R + `archivos` R).
--
-- Idempotente: se puede aplicar varias veces.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

-- 1. Nuevo modulo/permiso `tickets_cliente`
INSERT INTO modulos (codigo, descripcion, orden)
VALUES ('tickets_cliente', 'Todos los tickets del cliente', 35)
ON CONFLICT (codigo) DO UPDATE
   SET descripcion = EXCLUDED.descripcion,
       orden       = EXCLUDED.orden,
       activo      = true;

INSERT INTO permisos (id_modulo, nombre)
SELECT m.id_modulo, 'acceso'
  FROM modulos m
 WHERE m.codigo = 'tickets_cliente'
ON CONFLICT (id_modulo, nombre) DO NOTHING;

-- Roles internos: administrador R/W, agente y administrativo R.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       (r.nombre = 'administrador')
  FROM roles r
  JOIN modulos m  ON m.codigo = 'tickets_cliente'
  JOIN permisos p ON p.id_modulo = m.id_modulo
 WHERE r.nombre IN ('administrador', 'agente', 'administrativo')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- 2. Nuevos roles para usuarios de clientes
INSERT INTO roles (nombre, descripcion, es_del_sistema) VALUES
  ('cliente_todos_tickets', 'Usuario de cliente: ve todos los tickets de su organizacion', true),
  ('cliente_comprobantes',  'Usuario de cliente: consulta los comprobantes de su organizacion', true)
ON CONFLICT (nombre) DO UPDATE
   SET descripcion    = EXCLUDED.descripcion,
       es_del_sistema = true;

-- Reafirmar descripcion de `usuario_cliente`
UPDATE roles
   SET descripcion = 'Usuario de cliente: solo ve sus propios tickets'
 WHERE nombre = 'usuario_cliente';

-- Permisos de `cliente_todos_tickets`: tickets (R/W), tickets_cliente (R), archivos (R/W)
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       m.codigo IN ('tickets', 'archivos')
  FROM roles r
  JOIN modulos m  ON m.codigo IN ('tickets', 'tickets_cliente', 'archivos')
  JOIN permisos p ON p.id_modulo = m.id_modulo
 WHERE r.nombre = 'cliente_todos_tickets'
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- Permisos de `cliente_comprobantes`: comprobantes (R) y archivos (R, para bajar PDFs)
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       false
  FROM roles r
  JOIN modulos m  ON m.codigo IN ('comprobantes', 'archivos')
  JOIN permisos p ON p.id_modulo = m.id_modulo
 WHERE r.nombre = 'cliente_comprobantes'
ON CONFLICT (id_rol, id_permiso) DO NOTHING;
