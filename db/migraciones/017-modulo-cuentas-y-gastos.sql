-- =====================================================================
-- Migracion 017 · Modulo de cuentas, cajas e imputacion de gastos
--
-- Basado en la planilla "Finanzas Basalto":
--   1. Permiso de modulo `cuentas` (solo back office: administrador y
--      administrativo con lectura + escritura).
--   2. `configuracion_financiera` (singleton id=1): mes de inicio,
--      tipo de cambio USD -> ARS y tope anual de monotributo.
--   3. `cajas`: caja en pesos bancarizada, caja en efectivo y caja en USD
--      con saldo inicial configurable.
--   4. `cuentas`: cuentas de imputacion / centros de costo, incluyendo
--      `Basalto` (operativa) y `Personal dueno` (`es_personal = true`).
--   5. `categorias_movimiento`: categorias para ingresos, egresos y
--      gastos personales del dueno (Ocio, Cuidado personal, Salud, etc.).
--   6. `movimientos_financieros`: movimientos reales/previstos, gastos
--      libres en cualquier cuenta, imputacion de comprobantes y pases
--      entre cajas (compra_usd, extraccion, deposito).
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/017-modulo-cuentas-y-gastos.sql db:/tmp/m17.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m17.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

BEGIN;

-- ---------------------------------------------------------------------
-- 1) Modulo y permisos RBAC
-- ---------------------------------------------------------------------
INSERT INTO modulos (codigo, descripcion, orden)
VALUES ('cuentas', 'Cuentas, cajas e imputacion de gastos', 85)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO permisos (id_modulo, nombre)
SELECT m.id_modulo, 'acceso'
FROM modulos m
WHERE m.codigo = 'cuentas'
ON CONFLICT (id_modulo, nombre) DO NOTHING;

INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
SELECT r.id_rol,
       p.id_permiso,
       true,
       true
FROM roles r
JOIN modulos  m ON m.codigo = 'cuentas'
JOIN permisos p ON p.id_modulo = m.id_modulo
WHERE r.nombre IN ('superusuario', 'administrador', 'administrativo')
ON CONFLICT (id_rol, id_permiso) DO UPDATE
  SET lectura = true, escritura = true;

-- Asegura que usuario_cliente nunca tenga acceso al modulo financiero
DELETE FROM roles_permisos rp
 USING roles r, permisos p, modulos m
 WHERE rp.id_rol = r.id_rol
   AND rp.id_permiso = p.id_permiso
   AND p.id_modulo = m.id_modulo
   AND r.nombre = 'usuario_cliente'
   AND m.codigo = 'cuentas';

-- ---------------------------------------------------------------------
-- 2) Configuracion financiera (singleton id = 1)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS configuracion_financiera (
  id                     smallint      PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mes_inicio             date          NOT NULL DEFAULT date_trunc('year', current_date)::date,
  tipo_cambio_usd        numeric(14,2) NOT NULL DEFAULT 1575.00 CHECK (tipo_cambio_usd > 0),
  tope_monotributo_anual numeric(14,2) NOT NULL DEFAULT 0 CHECK (tope_monotributo_anual >= 0),
  fecha_creacion         timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion    timestamptz   NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS configuracion_financiera_set_fecha_actualizacion ON configuracion_financiera;
CREATE TRIGGER configuracion_financiera_set_fecha_actualizacion
  BEFORE UPDATE ON configuracion_financiera
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO configuracion_financiera (id, mes_inicio, tipo_cambio_usd, tope_monotributo_anual)
VALUES (1, date_trunc('year', current_date)::date, 1575.00, 0)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE configuracion_financiera IS
  'Parametros globales de finanzas: mes de inicio del resumen, TC USD->ARS de referencia y tope anual de monotributo.';

-- ---------------------------------------------------------------------
-- 3) Cajas (efectivo ARS, bancarizada ARS, caja USD)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cajas (
  id_caja             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo              varchar(40)   NOT NULL UNIQUE,
  nombre              varchar(80)   NOT NULL UNIQUE,
  tipo                varchar(20)   NOT NULL CHECK (tipo IN ('bancarizada', 'efectivo', 'usd')),
  moneda              varchar(3)    NOT NULL CHECK (moneda IN ('ARS', 'USD')),
  saldo_inicial       numeric(14,2) NOT NULL DEFAULT 0,
  descripcion         varchar(200),
  activa              boolean       NOT NULL DEFAULT true,
  orden               integer       NOT NULL DEFAULT 0,
  fecha_creacion      timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT cajas_tipo_moneda_chk CHECK (
    (tipo = 'usd' AND moneda = 'USD') OR
    (tipo IN ('bancarizada', 'efectivo') AND moneda = 'ARS')
  )
);

DROP TRIGGER IF EXISTS cajas_set_fecha_actualizacion ON cajas;
CREATE TRIGGER cajas_set_fecha_actualizacion
  BEFORE UPDATE ON cajas
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO cajas (codigo, nombre, tipo, moneda, saldo_inicial, descripcion, orden)
VALUES
  ('bancarizada_ars', 'Caja en pesos bancarizada', 'bancarizada', 'ARS', 0, 'Cuenta bancaria y Mercado Pago en pesos.', 10),
  ('efectivo_ars',    'Caja en efectivo',          'efectivo',    'ARS', 0, 'Efectivo disponible en pesos.', 20),
  ('caja_usd',        'Caja en USD',               'usd',         'USD', 0, 'Saldo disponible en dolares estadounidenses.', 30)
ON CONFLICT (codigo) DO NOTHING;

COMMENT ON TABLE cajas IS
  'Fondos fisicos o bancarios donde entra y sale el dinero (pesos bancarizados, efectivo ARS y dolares USD).';

-- ---------------------------------------------------------------------
-- 4) Cuentas de imputacion (Basalto operativa, Personal dueno, proyectos, etc.)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cuentas (
  id_cuenta           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo              varchar(40) NOT NULL UNIQUE,
  nombre              varchar(80) NOT NULL UNIQUE,
  tipo                varchar(20) NOT NULL CHECK (tipo IN ('operativa', 'personal_dueno', 'proyecto', 'otra')),
  es_personal         boolean     NOT NULL DEFAULT false,
  descripcion         varchar(200),
  activa              boolean     NOT NULL DEFAULT true,
  orden               integer     NOT NULL DEFAULT 0,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS cuentas_set_fecha_actualizacion ON cuentas;
CREATE TRIGGER cuentas_set_fecha_actualizacion
  BEFORE UPDATE ON cuentas
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

INSERT INTO cuentas (codigo, nombre, tipo, es_personal, descripcion, orden)
VALUES
  ('basalto',        'Basalto',        'operativa',      false, 'Cuenta operativa principal del negocio.', 10),
  ('personal_dueno', 'Personal dueño', 'personal_dueno', true,  'Retiros y gastos personales del dueño (no impactan en la ganancia operativa).', 20)
ON CONFLICT (codigo) DO NOTHING;

COMMENT ON TABLE cuentas IS
  'Cuentas de imputacion para comprobantes y gastos libres. Las cuentas con es_personal=true registran retiros/gastos personales del dueno.';

-- ---------------------------------------------------------------------
-- 5) Categorias de movimiento (ingreso, egreso y personal del dueno)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias_movimiento (
  id_categoria        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              varchar(80) NOT NULL,
  ambito              varchar(20) NOT NULL CHECK (ambito IN ('ingreso', 'egreso', 'personal')),
  activa              boolean     NOT NULL DEFAULT true,
  orden               integer     NOT NULL DEFAULT 0,
  fecha_creacion      timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS categorias_movimiento_ambito_nombre_uq
  ON categorias_movimiento (ambito, lower(nombre));

DROP TRIGGER IF EXISTS categorias_movimiento_set_fecha_actualizacion ON categorias_movimiento;
CREATE TRIGGER categorias_movimiento_set_fecha_actualizacion
  BEFORE UPDATE ON categorias_movimiento
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

-- Categorias de ingreso (hoja Config)
INSERT INTO categorias_movimiento (nombre, ambito, orden)
VALUES
  ('Abonos mensuales / soporte',   'ingreso', 10),
  ('Proyectos y desarrollos',      'ingreso', 20),
  ('Venta de hardware / licencias','ingreso', 30),
  ('Otros ingresos',               'ingreso', 40)
ON CONFLICT (ambito, lower(nombre)) DO NOTHING;

-- Categorias de egreso operativo (hoja Config)
INSERT INTO categorias_movimiento (nombre, ambito, orden)
VALUES
  ('Sueldos y honorarios del equipo', 'egreso', 10),
  ('Monotributo',                     'egreso', 20),
  ('Software y suscripciones',        'egreso', 30),
  ('Hosting, VPS y dominios',         'egreso', 40),
  ('Hardware para clientes',          'egreso', 50),
  ('Equipamiento propio',             'egreso', 60),
  ('Publicidad y marketing',          'egreso', 70),
  ('Contador y gestiones',            'egreso', 80),
  ('Comisiones bancarias / MP',       'egreso', 90),
  ('Viáticos y transporte',           'egreso', 100),
  ('Inversión (proyectos propios)',   'egreso', 110),
  ('Otros gastos',                    'egreso', 120)
ON CONFLICT (ambito, lower(nombre)) DO NOTHING;

-- Categorias personales del dueno (hoja Gastos personales + requerimiento)
INSERT INTO categorias_movimiento (nombre, ambito, orden)
VALUES
  ('Ocio',             'personal', 10),
  ('Salidas',          'personal', 20),
  ('Cuidado personal', 'personal', 30),
  ('Salud',            'personal', 40),
  ('Comida',           'personal', 50),
  ('Mascota',          'personal', 60),
  ('Transporte',       'personal', 70),
  ('Regalos',          'personal', 80),
  ('Ropa',             'personal', 90),
  ('Ahorro',           'personal', 100),
  ('Otros',            'personal', 110)
ON CONFLICT (ambito, lower(nombre)) DO NOTHING;

COMMENT ON TABLE categorias_movimiento IS
  'Catalogo de categorias por ambito: ingreso, egreso operativo y gastos personales del dueno.';

-- ---------------------------------------------------------------------
-- 6) Movimientos financieros e imputacion de comprobantes / gastos libres
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS movimientos_financieros (
  id_movimiento              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha                      date          NOT NULL,
  tipo                       varchar(20)   NOT NULL CHECK (
    tipo IN ('ingreso', 'egreso', 'retiro', 'compra_usd', 'extraccion', 'deposito')
  ),
  estado                     varchar(20)   NOT NULL DEFAULT 'real' CHECK (estado IN ('real', 'previsto')),
  id_cuenta                  uuid          REFERENCES cuentas (id_cuenta) ON DELETE RESTRICT,
  id_caja                    uuid          NOT NULL REFERENCES cajas (id_caja) ON DELETE RESTRICT,
  id_caja_destino            uuid          REFERENCES cajas (id_caja) ON DELETE RESTRICT,
  id_categoria               uuid          REFERENCES categorias_movimiento (id_categoria) ON DELETE RESTRICT,
  id_comprobante             uuid          REFERENCES comprobantes (id_comprobante) ON DELETE RESTRICT,
  id_partner                 uuid          REFERENCES partners (id_partner) ON DELETE RESTRICT,
  contraparte_libre          varchar(120),
  descripcion                varchar(300)  NOT NULL,
  medio_pago                 varchar(40),
  monto_ars                  numeric(14,2) NOT NULL CHECK (monto_ars > 0),
  monto_usd                  numeric(14,2) CHECK (monto_usd IS NULL OR monto_usd > 0),
  tc_aplicado                numeric(14,2) CHECK (tc_aplicado IS NULL OR tc_aplicado > 0),
  facturado                  boolean       NOT NULL DEFAULT false,
  numero_comprobante_externo varchar(60),
  creado_por                 uuid          REFERENCES usuarios (id_usuario) ON DELETE SET NULL,
  fecha_creacion             timestamptz   NOT NULL DEFAULT now(),
  fecha_actualizacion        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT movimientos_cuenta_segun_tipo_chk CHECK (
    (tipo IN ('ingreso', 'egreso', 'retiro') AND id_cuenta IS NOT NULL) OR
    (tipo IN ('compra_usd', 'extraccion', 'deposito') AND id_caja_destino IS NOT NULL AND id_caja <> id_caja_destino)
  )
);

CREATE INDEX IF NOT EXISTS movimientos_financieros_fecha_idx
  ON movimientos_financieros (fecha DESC, fecha_creacion DESC);

CREATE INDEX IF NOT EXISTS movimientos_financieros_cuenta_idx
  ON movimientos_financieros (id_cuenta)
  WHERE id_cuenta IS NOT NULL;

CREATE INDEX IF NOT EXISTS movimientos_financieros_caja_idx
  ON movimientos_financieros (id_caja);

CREATE INDEX IF NOT EXISTS movimientos_financieros_caja_destino_idx
  ON movimientos_financieros (id_caja_destino)
  WHERE id_caja_destino IS NOT NULL;

CREATE INDEX IF NOT EXISTS movimientos_financieros_comprobante_idx
  ON movimientos_financieros (id_comprobante)
  WHERE id_comprobante IS NOT NULL;

CREATE INDEX IF NOT EXISTS movimientos_financieros_estado_tipo_idx
  ON movimientos_financieros (estado, tipo, fecha);

DROP TRIGGER IF EXISTS movimientos_financieros_set_fecha_actualizacion ON movimientos_financieros;
CREATE TRIGGER movimientos_financieros_set_fecha_actualizacion
  BEFORE UPDATE ON movimientos_financieros
  FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();

COMMENT ON TABLE movimientos_financieros IS
  'Libro de movimientos financieros: imputacion de comprobantes, gastos libres por cuenta (incluido Personal dueno) y pases entre cajas.';

COMMIT;
