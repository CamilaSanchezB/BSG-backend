-- =====================================================================
-- Migracion 021 · Modulo completo de control de activos
--
-- Inspirado en Shelf.nu y AssetTiger:
--   1. Modulo RBAC `activos` (lectura y escritura para roles internos).
--   2. `categorias_activos`: catalogo de categorias con prefijo de codigo.
--   3. `ubicaciones_activos`: ubicaciones fisicas (propias o de partners).
--   4. `configuracion_qr_partners`: configuracion de etiquetas QR por
--      partner (solo_qr, con_texto, con_texto_y_logo) + logo propio, con
--      fila default para Basalto (`id_partner IS NULL`).
--   5. `activos`: ABM principal de activos con seguimiento de estado,
--      condicion, ubicacion, partner, responsable, cuenta y QR.
--   6. `activos_mantenimientos`: mantenimientos preventivos, correctivos,
--      reparaciones, calibraciones e inspecciones.
--   7. `activos_imputaciones`: historico de imputaciones (asignacion,
--      devolucion, transferencia, inspeccion, baja) con comentarios y fotos.
--   8. `activos_archivos`: vinculo de fotos/adjuntos con `archivos`.
--
-- Idempotente: se puede aplicar varias veces.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

-- ---------------------------------------------------------------------
-- 1) Modulo y permisos RBAC
-- ---------------------------------------------------------------------
INSERT INTO modulos (codigo, descripcion, orden)
VALUES ('activos', 'Control de activos, mantenimientos e imputaciones', 45)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO permisos (id_modulo, nombre)
SELECT m.id_modulo, 'acceso'
FROM modulos m
WHERE m.codigo = 'activos'
ON CONFLICT (id_modulo, nombre) DO NOTHING;

INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       true
FROM roles r
JOIN modulos  m ON m.codigo = 'activos'
JOIN permisos p ON p.id_modulo = m.id_modulo
WHERE r.nombre IN ('superusuario', 'administrador', 'agente', 'administrativo')
ON CONFLICT (id_rol, id_permiso) DO UPDATE
  SET lectura = true, escritura = true;

-- ---------------------------------------------------------------------
-- 2) Categorias de activos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias_activos (
  id_categoria        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              varchar(80) NOT NULL,
  prefijo             varchar(12) NOT NULL DEFAULT 'ACT',
  descripcion         varchar(250),
  color               varchar(24) NOT NULL DEFAULT 'primario',
  activa              boolean     NOT NULL DEFAULT true,
  orden               integer     NOT NULL DEFAULT 0,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS categorias_activos_nombre_uq
  ON categorias_activos (lower(nombre));

DROP TRIGGER IF EXISTS categorias_activos_set_fecha_actualizacion ON categorias_activos;
CREATE TRIGGER categorias_activos_set_fecha_actualizacion
  BEFORE UPDATE ON categorias_activos
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO categorias_activos (nombre, prefijo, descripcion, color, orden)
VALUES
  ('Notebooks y PCs',         'NB',  'Computadoras portatiles, escritorios y workstations.', 'primario', 10),
  ('Monitores y Perifericos', 'PER', 'Monitores, teclados, mouses, docks y accesorios.',     'info',     20),
  ('Redes y Servidores',      'RED', 'Routers, switches, access points, NAS y servidores.',  'aviso',    30),
  ('Telefonia y Moviles',     'MOV', 'Celulares, tablets y telefonos IP.',                   'exito',    40),
  ('Mobiliario',              'MOB', 'Sillas ergonomicas, escritorios y equipamiento.',      'neutro',   50),
  ('Herramientas',            'HER', 'Herramientas tecnicas, testers y equipamiento campo.', 'aviso',    60),
  ('Vehiculos',               'VEH', 'Vehiculos utilitarios y flota.',                       'primario', 70),
  ('Otros activos',           'ACT', 'Equipamiento general no clasificado.',                 'neutro',   80)
ON CONFLICT (lower(nombre)) DO NOTHING;

-- ---------------------------------------------------------------------
-- 3) Ubicaciones de activos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ubicaciones_activos (
  id_ubicacion        uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              varchar(100) NOT NULL,
  codigo              varchar(24),
  direccion           varchar(200),
  id_partner          uuid         REFERENCES partners (id_partner) ON DELETE SET NULL,
  descripcion         varchar(250),
  activa              boolean      NOT NULL DEFAULT true,
  fecha_creacion      timestamptz  NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ubicaciones_activos_nombre_partner_uq
  ON ubicaciones_activos (lower(nombre), coalesce(id_partner, '00000000-0000-0000-0000-000000000000'::uuid));

DROP TRIGGER IF EXISTS ubicaciones_activos_set_fecha_actualizacion ON ubicaciones_activos;
CREATE TRIGGER ubicaciones_activos_set_fecha_actualizacion
  BEFORE UPDATE ON ubicaciones_activos
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO ubicaciones_activos (nombre, codigo, descripcion)
VALUES
  ('Oficina Central / Deposito Basalto', 'DEP-BSG', 'Ubicacion principal de resguardo y entrega de activos.')
ON CONFLICT (lower(nombre), coalesce(id_partner, '00000000-0000-0000-0000-000000000000'::uuid)) DO NOTHING;

-- ---------------------------------------------------------------------
-- 4) Configuracion de QR por partner (y default de Basalto con id_partner NULL)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS configuracion_qr_partners (
  id_configuracion    uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  id_partner          uuid         UNIQUE REFERENCES partners (id_partner) ON DELETE CASCADE,
  modo_default        varchar(24)  NOT NULL DEFAULT 'con_texto_y_logo'
                      CHECK (modo_default IN ('solo_qr', 'con_texto', 'con_texto_y_logo')),
  texto_superior      varchar(80),
  texto_inferior      varchar(120),
  mostrar_codigo      boolean      NOT NULL DEFAULT true,
  mostrar_nombre      boolean      NOT NULL DEFAULT true,
  id_archivo_logo     uuid         REFERENCES archivos (id_archivo) ON DELETE SET NULL,
  fecha_creacion      timestamptz  NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS configuracion_qr_partners_default_uq
  ON configuracion_qr_partners ((id_partner IS NULL))
  WHERE id_partner IS NULL;

DROP TRIGGER IF EXISTS configuracion_qr_partners_set_fecha_actualizacion ON configuracion_qr_partners;
CREATE TRIGGER configuracion_qr_partners_set_fecha_actualizacion
  BEFORE UPDATE ON configuracion_qr_partners
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO configuracion_qr_partners (
  id_partner, modo_default, texto_superior, texto_inferior, mostrar_codigo, mostrar_nombre
)
SELECT NULL, 'con_texto_y_logo', 'BASALTO', 'Propiedad de Basalto', true, true
WHERE NOT EXISTS (
  SELECT 1 FROM configuracion_qr_partners WHERE id_partner IS NULL
);

-- ---------------------------------------------------------------------
-- 5) Activos (ABM principal)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activos (
  id_activo           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo              varchar(40)   NOT NULL,
  nombre              varchar(160)  NOT NULL,
  descripcion         text,
  id_categoria        uuid          REFERENCES categorias_activos (id_categoria) ON DELETE RESTRICT,
  estado              varchar(24)   NOT NULL DEFAULT 'disponible'
                      CHECK (estado IN (
                        'disponible',
                        'asignado',
                        'en_mantenimiento',
                        'en_reparacion',
                        'dado_de_baja',
                        'extraviado'
                      )),
  condicion           varchar(20)   NOT NULL DEFAULT 'bueno'
                      CHECK (condicion IN ('excelente', 'bueno', 'regular', 'malo')),
  marca               varchar(80),
  modelo              varchar(100),
  numero_serie        varchar(120),
  id_ubicacion        uuid          REFERENCES ubicaciones_activos (id_ubicacion) ON DELETE SET NULL,
  id_partner          uuid          REFERENCES partners (id_partner) ON DELETE SET NULL,
  id_responsable      uuid          REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  responsable_externo varchar(120),
  id_cuenta           uuid          REFERENCES cuentas (id_cuenta) ON DELETE SET NULL,
  id_proveedor        uuid          REFERENCES partners (id_partner) ON DELETE SET NULL,
  fecha_compra        date,
  valor_compra        numeric(14,2) CHECK (valor_compra IS NULL OR valor_compra >= 0),
  moneda              varchar(3)    NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS', 'USD')),
  garantia_hasta      date,
  notas               text,
  id_archivo_foto     uuid          REFERENCES archivos (id_archivo) ON DELETE SET NULL,
  qr_modo             varchar(24)   CHECK (qr_modo IS NULL OR qr_modo IN ('solo_qr', 'con_texto', 'con_texto_y_logo')),
  qr_texto_superior   varchar(80),
  qr_texto_inferior   varchar(120),
  activo              boolean       NOT NULL DEFAULT true,
  creado_por          uuid          REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  fecha_creacion      timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS activos_codigo_uq ON activos (upper(codigo));
CREATE INDEX IF NOT EXISTS activos_estado_idx ON activos (estado);
CREATE INDEX IF NOT EXISTS activos_categoria_idx ON activos (id_categoria);
CREATE INDEX IF NOT EXISTS activos_partner_idx ON activos (id_partner);
CREATE INDEX IF NOT EXISTS activos_ubicacion_idx ON activos (id_ubicacion);
CREATE INDEX IF NOT EXISTS activos_responsable_idx ON activos (id_responsable);
CREATE INDEX IF NOT EXISTS activos_activo_idx ON activos (activo);

DROP TRIGGER IF EXISTS activos_set_fecha_actualizacion ON activos;
CREATE TRIGGER activos_set_fecha_actualizacion
  BEFORE UPDATE ON activos
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

-- ---------------------------------------------------------------------
-- 6) Mantenimientos y reparaciones
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activos_mantenimientos (
  id_mantenimiento      uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  id_activo             uuid          NOT NULL REFERENCES activos (id_activo) ON DELETE CASCADE,
  tipo                  varchar(24)   NOT NULL
                        CHECK (tipo IN ('preventivo', 'correctivo', 'reparacion', 'calibracion', 'inspeccion')),
  estado                varchar(24)   NOT NULL DEFAULT 'programado'
                        CHECK (estado IN ('programado', 'en_curso', 'completado', 'cancelado')),
  prioridad             varchar(16)   NOT NULL DEFAULT 'media'
                        CHECK (prioridad IN ('baja', 'media', 'alta', 'critica')),
  titulo                varchar(160)  NOT NULL,
  descripcion           text,
  fecha_programada      date,
  fecha_inicio          date,
  fecha_fin             date,
  proximo_mantenimiento date,
  id_proveedor          uuid          REFERENCES partners (id_partner) ON DELETE SET NULL,
  tecnico_responsable   varchar(120),
  costo                 numeric(14,2) CHECK (costo IS NULL OR costo >= 0),
  moneda                varchar(3)    NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS', 'USD')),
  resolucion            text,
  creado_por            uuid          REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  fecha_creacion        timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion   timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activos_mantenimientos_activo_idx ON activos_mantenimientos (id_activo);
CREATE INDEX IF NOT EXISTS activos_mantenimientos_estado_idx ON activos_mantenimientos (estado);
CREATE INDEX IF NOT EXISTS activos_mantenimientos_fecha_idx ON activos_mantenimientos (fecha_programada);

DROP TRIGGER IF EXISTS activos_mantenimientos_set_fecha_actualizacion ON activos_mantenimientos;
CREATE TRIGGER activos_mantenimientos_set_fecha_actualizacion
  BEFORE UPDATE ON activos_mantenimientos
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

-- ---------------------------------------------------------------------
-- 7) Imputaciones (historico de asignaciones/custodia con comentarios y fotos)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activos_imputaciones (
  id_imputacion             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  id_activo                 uuid         NOT NULL REFERENCES activos (id_activo) ON DELETE CASCADE,
  tipo                      varchar(24)  NOT NULL
                            CHECK (tipo IN ('asignacion', 'devolucion', 'transferencia', 'inspeccion', 'baja')),
  fecha                     timestamptz  NOT NULL DEFAULT now(),
  fecha_devolucion_estimada date,
  id_partner                uuid         REFERENCES partners (id_partner) ON DELETE SET NULL,
  id_usuario_responsable    uuid         REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  responsable_externo       varchar(120),
  id_cuenta                 uuid         REFERENCES cuentas (id_cuenta) ON DELETE SET NULL,
  id_ubicacion              uuid         REFERENCES ubicaciones_activos (id_ubicacion) ON DELETE SET NULL,
  condicion_registrada      varchar(20)
                            CHECK (condicion_registrada IS NULL OR condicion_registrada IN ('excelente', 'bueno', 'regular', 'malo')),
  comentario                text         NOT NULL,
  registrado_por            uuid         REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  fecha_creacion            timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activos_imputaciones_activo_idx ON activos_imputaciones (id_activo, fecha DESC);
CREATE INDEX IF NOT EXISTS activos_imputaciones_partner_idx ON activos_imputaciones (id_partner);
CREATE INDEX IF NOT EXISTS activos_imputaciones_responsable_idx ON activos_imputaciones (id_usuario_responsable);

-- ---------------------------------------------------------------------
-- 8) Archivos / Fotos de activos, imputaciones y mantenimientos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activos_archivos (
  id_activo_archivo uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  id_archivo        uuid        NOT NULL UNIQUE REFERENCES archivos (id_archivo) ON DELETE RESTRICT,
  id_activo         uuid        REFERENCES activos (id_activo) ON DELETE CASCADE,
  id_imputacion     uuid        REFERENCES activos_imputaciones (id_imputacion) ON DELETE CASCADE,
  id_mantenimiento  uuid        REFERENCES activos_mantenimientos (id_mantenimiento) ON DELETE CASCADE,
  epigrafe          varchar(200),
  fecha_creacion    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT activos_archivos_un_origen_chk CHECK (
    num_nonnulls(id_activo, id_imputacion, id_mantenimiento) = 1
  )
);

CREATE INDEX IF NOT EXISTS activos_archivos_activo_idx ON activos_archivos (id_activo);
CREATE INDEX IF NOT EXISTS activos_archivos_imputacion_idx ON activos_archivos (id_imputacion);
CREATE INDEX IF NOT EXISTS activos_archivos_mantenimiento_idx ON activos_archivos (id_mantenimiento);

COMMIT;
