-- =====================================================================
-- BASALTO · Datos semilla de catalogos (Etapa 01)
-- Requiere: db/schema.sql aplicado.
-- Idempotente: se puede correr varias veces.
-- =====================================================================

-- client_encoding explicito: psql toma el del entorno del contenedor y, si
-- ahi la locale no es UTF-8, interpreta este archivo UTF-8 como LATIN1 y
-- guarda los acentos doble-codificados. Puesto aca viaja con el archivo y no
-- depende de como lo invoquen.
SET client_encoding = 'UTF8';

SET search_path TO basalto, public;

-- ---------------------------------------------------------------------
-- Modulos
-- ---------------------------------------------------------------------
INSERT INTO modulos (codigo, descripcion, orden) VALUES
  ('usuarios',     'Usuarios y accesos',        10),
  ('partners',     'Clientes y proveedores',    20),
  ('tickets',      'Mesa de ayuda',             30),
  ('productos',    'Productos y servicios',     40),
  ('precios',      'Listas de precios',         50),
  ('comprobantes', 'Comprobantes y facturacion',60),
  ('archivos',     'Archivos adjuntos',         70),
  -- `archivos` gobierna subir y bajar el adjunto de un ticket propio, que lo
  -- necesita cualquiera que use la mesa de ayuda. `explorador` gobierna
  -- navegar el arbol de archivos de TODOS los clientes, que es back office.
  -- Son dos permisos porque son dos cosas: cerrar el explorador no tiene que
  -- romperle la descarga de adjuntos a un usuario de cliente (A.5.15).
  ('explorador',   'Explorador de archivos',    80)
ON CONFLICT (codigo) DO NOTHING;


-- ---------------------------------------------------------------------
-- Permisos: una entrada por modulo. El alcance (lectura / escritura) se
-- define por rol en roles_permisos.
-- ---------------------------------------------------------------------
INSERT INTO permisos (id_modulo, nombre)
SELECT m.id_modulo, 'acceso'
FROM modulos m
ON CONFLICT (id_modulo, nombre) DO NOTHING;


-- ---------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------
INSERT INTO roles (nombre, descripcion) VALUES
  ('superusuario',    'Acceso total al sistema y visualizacion de contrasenas'),
  ('administrador',   'Acceso total al sistema'),
  ('agente',          'Atiende tickets y gestiona su cartera de clientes'),
  ('administrativo',  'Partners, productos, precios y comprobantes'),
  ('usuario_cliente', 'Usuario externo: solo sus propios tickets')
ON CONFLICT (nombre) DO NOTHING;


-- Superusuario y Administrador: lectura y escritura en todo.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol, p.id_permiso, true, true
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre IN ('superusuario', 'administrador')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- Agente: escribe en tickets y archivos; lee partners, productos y precios.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       m.codigo IN ('tickets', 'archivos')
FROM roles r
JOIN permisos p ON true
JOIN modulos  m ON m.id_modulo = p.id_modulo
WHERE r.nombre = 'agente'
  AND m.codigo IN ('tickets', 'archivos', 'partners', 'productos', 'precios',
                   -- solo lectura: ya ve los adjuntos de los tickets que
                   -- atiende, el explorador no le agrega alcance nuevo
                   'explorador')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- Administrativo: escribe en el circuito comercial; lee tickets.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       m.codigo <> 'tickets'
FROM roles r
JOIN permisos p ON true
JOIN modulos  m ON m.id_modulo = p.id_modulo
WHERE r.nombre = 'administrativo'
  AND m.codigo IN ('partners', 'productos', 'precios', 'comprobantes', 'archivos', 'tickets',
                   'explorador')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- Usuario cliente: solo tickets y adjuntos.
--
-- Historia de `partners`, por si alguien la busca: se le concedio lectura
-- para que el panel usara un unico selector de cliente para los dos tipos de
-- usuario. Resulto innecesario: a un usuario de cliente no se le muestra ese
-- selector, porque no manda `idCliente` (el backend le pone el suyo). Con el
-- permiso puesto, el menu le mostraba una seccion "Clientes" con una sola
-- fila: su propia organizacion.
--
-- Se saca por menor privilegio (A.5.15): un usuario de cliente no necesita
-- enumerar partners. Si en algun momento hace falta una pantalla "mi
-- organizacion", se vuelve a agregar 'partners' a la lista de abajo y el
-- alcance por SQL ya garantiza que solo vea el suyo.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol, p.id_permiso, true, true
FROM roles r
JOIN permisos p ON true
JOIN modulos  m ON m.id_modulo = p.id_modulo
WHERE r.nombre = 'usuario_cliente'
  AND m.codigo IN ('tickets', 'archivos')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- ON CONFLICT DO NOTHING no borra filas que ya existen, asi que se revoca
-- explicitamente para que las bases creadas con la version anterior
-- converjan al mismo estado.
DELETE FROM roles_permisos rp
 USING roles r, permisos p, modulos m
 WHERE rp.id_rol = r.id_rol
   AND rp.id_permiso = p.id_permiso
   AND p.id_modulo = m.id_modulo
   AND r.nombre = 'usuario_cliente'
   AND m.codigo IN ('partners', 'explorador');


-- ---------------------------------------------------------------------
-- Estados de tickets
-- ---------------------------------------------------------------------
--
-- `es_final` decide si al entrar al estado se completa `fecha_cierre`.
-- `resuelto` NO es final: el ticket esta resuelto pero pendiente de que el
-- cliente lo confirme, y la maquina de estados admite `resuelto -> cerrado`
-- y la reapertura `resuelto -> en_progreso`. Marcarlo final cerraria el
-- ticket antes de que nadie confirme nada, y habria que limpiar la fecha al
-- reabrir. Finales de verdad son solo `cerrado` y `cancelado`.
INSERT INTO estados_tickets (codigo, descripcion, orden, es_final) VALUES
  ('nuevo',       'Nuevo',               10, false),
  ('asignado',    'Asignado',            20, false),
  ('en_progreso', 'En progreso',         30, false),
  ('en_espera',   'En espera de cliente',40, false),
  ('resuelto',    'Resuelto',            50, false),
  ('cerrado',     'Cerrado',             60, true),
  ('cancelado',   'Cancelado',           70, true)
ON CONFLICT (codigo) DO NOTHING;

-- ON CONFLICT DO NOTHING no corrige filas que ya existen, asi que se
-- reafirma el valor para bases creadas antes de este cambio.
UPDATE estados_tickets SET es_final = false WHERE codigo = 'resuelto' AND es_final;


-- ---------------------------------------------------------------------
-- Tipos de partner
-- ---------------------------------------------------------------------
INSERT INTO tipos_partners (codigo, descripcion) VALUES
  ('empresa',       'Empresa'),
  ('pyme',          'PyME'),
  ('organismo',     'Organismo publico'),
  ('particular',    'Particular'),
  ('revendedor',    'Revendedor'),
  ('proveedor_srv', 'Proveedor de servicios')
ON CONFLICT (codigo) DO NOTHING;


-- ---------------------------------------------------------------------
-- Lista de precios base
-- ---------------------------------------------------------------------
--
-- `clasificacion` la agrego la migracion 004 como NOT NULL, asi que el seed
-- tiene que nombrarla o deja de ser re-ejecutable. BASE es de venta: es la
-- lista que se le asigna a un partner cliente.
INSERT INTO listas_precios (codigo, descripcion, clasificacion, valor_um) VALUES
  ('BASE', 'Lista base', 'cliente', 1.00)
ON CONFLICT (codigo) DO NOTHING;
