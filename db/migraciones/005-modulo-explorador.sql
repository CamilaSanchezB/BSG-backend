-- ---------------------------------------------------------------------
-- 005 · Modulo `explorador`: permiso propio para el explorador de archivos
-- ---------------------------------------------------------------------
--
-- Idempotente. Se puede correr sobre una base ya creada.
--
--   docker exec -i -e PGCLIENTENCODING=UTF8 bsg-postgres \
--     psql -U basalto -d basalto -v ON_ERROR_STOP=1 \
--     < db/migraciones/005-modulo-explorador.sql
--
-- ---------------------------------------------------------------------
-- POR QUE UN MODULO NUEVO Y NO REUSAR `archivos`
-- ---------------------------------------------------------------------
--
-- Decision del usuario: "tiene que haber un rol que administre el acceso a
-- este modulo". Con un solo permiso `archivos` eso no se puede expresar,
-- porque ese permiso hoy gobierna DOS cosas distintas:
--
--   * `POST /archivos` y `GET /archivos/:id` -- subir y bajar el adjunto de
--     un ticket propio. Lo necesita cualquiera que use la mesa de ayuda,
--     incluido un usuario de cliente.
--   * el explorador -- navegar el arbol de archivos de todos los clientes.
--     Es una pantalla de back office.
--
-- Revocarle `archivos` al rol `usuario_cliente` para cerrar el explorador
-- le romperia la descarga de adjuntos de sus propios tickets, que es
-- funcionalidad que el panel ya tiene andando. Separar el permiso es lo que
-- permite cerrar una cosa sin cerrar la otra (menor privilegio, A.5.15).
--
-- Desde el ABM de roles (`/roles`) el modulo aparece en la grilla como
-- cualquier otro, asi que el acceso queda administrable sin tocar SQL.
--
-- Reparto inicial:
--   administrador   lectura + escritura   (lo hace el CROSS JOIN de seed.sql)
--   administrativo  lectura + escritura   dueno del circuito comercial
--   agente          lectura               ya ve los adjuntos de los tickets
--   usuario_cliente nada                  no enumera archivos de terceros
--
-- `escritura` todavia no habilita ninguna operacion: no hay DELETE en el
-- explorador. Ver el comentario al pie.
-- ---------------------------------------------------------------------

SET client_encoding = 'UTF8';
SET search_path = basalto, public;

BEGIN;

-- 1. El modulo. `orden` 80 lo deja despues de `archivos` (70), que es el
--    modulo del que depende: sin poder bajar un archivo, navegarlo no sirve.
INSERT INTO modulos (codigo, descripcion, orden)
VALUES ('explorador', 'Explorador de archivos', 80)
ON CONFLICT (codigo) DO NOTHING;

-- 2. El permiso del modulo. Misma forma que el resto: una fila 'acceso' por
--    modulo, y el alcance se define por rol en roles_permisos.
INSERT INTO permisos (id_modulo, nombre)
SELECT m.id_modulo, 'acceso'
FROM modulos m
WHERE m.codigo = 'explorador'
ON CONFLICT (id_modulo, nombre) DO NOTHING;

-- 3. Reparto por rol.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       r.nombre IN ('administrador', 'administrativo')
FROM roles r
JOIN modulos  m ON m.codigo = 'explorador'
JOIN permisos p ON p.id_modulo = m.id_modulo
WHERE r.nombre IN ('administrador', 'administrativo', 'agente')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- 4. Convergencia: si una base quedo con el permiso concedido a
--    `usuario_cliente` (por un seed anterior o por un ABM), se revoca. El
--    ON CONFLICT DO NOTHING de arriba no borra filas existentes.
--
--    OJO: esto NO le toca `archivos`. Un usuario de cliente sigue pudiendo
--    subir y bajar los adjuntos de sus propios tickets.
DELETE FROM roles_permisos rp
 USING roles r, permisos p, modulos m
 WHERE rp.id_rol = r.id_rol
   AND rp.id_permiso = p.id_permiso
   AND p.id_modulo = m.id_modulo
   AND r.nombre = 'usuario_cliente'
   AND m.codigo = 'explorador';

COMMIT;

-- ---------------------------------------------------------------------
-- NO HAY DELETE EN EL EXPLORADOR, Y ES CONSECUENCIA DE DOS DECISIONES
-- ---------------------------------------------------------------------
--
-- El usuario definio que:
--   (a) solo se podrian borrar los archivos SIN VINCULAR -- un adjunto de un
--       ticket no, porque `archivos_detalle_tickets` es ON DELETE RESTRICT y
--       borrarlo romperia el hilo;
--   (b) los archivos sin vincular NO se muestran en el explorador.
--
-- Juntas dejan al borrado sin ningun objetivo alcanzable: lo unico borrable
-- es justamente lo que no se lista. Asi que no se expone `DELETE
-- /archivos/:id`. Los huerfanos los sigue levantando la limpieza por TTL
-- (ARCHIVOS_TTL_HORAS, por defecto 24).
--
-- Si mas adelante se quiere un "desvincular y borrar", es otra operacion:
-- hay que decidir que pasa con la entrada del hilo que lo mencionaba.
-- ---------------------------------------------------------------------

SELECT m.codigo AS modulo, r.nombre AS rol, rp.lectura, rp.escritura
  FROM modulos m
  JOIN permisos p        ON p.id_modulo = m.id_modulo
  LEFT JOIN roles_permisos rp ON rp.id_permiso = p.id_permiso
  LEFT JOIN roles r      ON r.id_rol = rp.id_rol
 WHERE m.codigo = 'explorador'
 ORDER BY r.nombre;
