-- =====================================================================
-- BASALTO · Datos semilla de catalogos (Etapa 01)
-- Requiere: db/schema.sql aplicado.
-- Idempotente: se puede correr varias veces.
-- =====================================================================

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
  ('archivos',     'Archivos adjuntos',         70)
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
  ('administrador',   'Acceso total al sistema'),
  ('agente',          'Atiende tickets y gestiona su cartera de clientes'),
  ('administrativo',  'Partners, productos, precios y comprobantes'),
  ('usuario_cliente', 'Usuario externo: solo sus propios tickets')
ON CONFLICT (nombre) DO NOTHING;


-- Administrador: lectura y escritura en todo.
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol, p.id_permiso, true, true
FROM roles r
CROSS JOIN permisos p
WHERE r.nombre = 'administrador'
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
  AND m.codigo IN ('tickets', 'archivos', 'partners', 'productos', 'precios')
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
  AND m.codigo IN ('partners', 'productos', 'precios', 'comprobantes', 'archivos', 'tickets')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;

-- Usuario cliente: escribe en tickets y adjuntos; lee partners.
--
-- La lectura de `partners` es necesaria para que el panel use un unico
-- selector de cliente para los dos tipos de usuario. No expone datos de
-- terceros: el filtro de alcance del repositorio limita el resultado a los
-- partners a los que el usuario esta habilitado (ISO 27001 A.8.3).
INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       m.codigo IN ('tickets', 'archivos')
FROM roles r
JOIN permisos p ON true
JOIN modulos  m ON m.id_modulo = p.id_modulo
WHERE r.nombre = 'usuario_cliente'
  AND m.codigo IN ('tickets', 'archivos', 'partners')
ON CONFLICT (id_rol, id_permiso) DO NOTHING;


-- ---------------------------------------------------------------------
-- Estados de tickets
-- ---------------------------------------------------------------------
INSERT INTO estados_tickets (codigo, descripcion, orden, es_final) VALUES
  ('nuevo',       'Nuevo',               10, false),
  ('asignado',    'Asignado',            20, false),
  ('en_progreso', 'En progreso',         30, false),
  ('en_espera',   'En espera de cliente',40, false),
  ('resuelto',    'Resuelto',            50, true),
  ('cerrado',     'Cerrado',             60, true),
  ('cancelado',   'Cancelado',           70, true)
ON CONFLICT (codigo) DO NOTHING;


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
INSERT INTO listas_precios (codigo, descripcion, valor_um) VALUES
  ('BASE', 'Lista base', 1.00)
ON CONFLICT (codigo) DO NOTHING;
