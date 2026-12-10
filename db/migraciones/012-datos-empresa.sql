-- =====================================================================
-- Migracion 012 · datos fiscales de la empresa emisora (BASALTO)
--
-- Tabla de fila unica (id = 1) con los datos del emisor que salen en la
-- cabecera de los comprobantes y se editan desde Configuracion:
--   * razon_social
--   * cuit (11 digitos)
--   * domicilio_comercial
--   * condicion_iva (reutiliza el enum basalto.condicion_iva)
--   * ingresos_brutos (numero de inscripcion o condicion)
--   * fecha_inicio_actividades (opcional segun normativa)
--
-- Idempotente: se puede aplicar varias veces.
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

CREATE TABLE IF NOT EXISTS datos_empresa (
  id                       smallint PRIMARY KEY DEFAULT 1,
  razon_social             text NOT NULL DEFAULT 'BASALTO',
  cuit                     varchar(11),
  domicilio_comercial      text,
  condicion_iva            condicion_iva,
  ingresos_brutos          varchar(60),
  fecha_inicio_actividades date,
  fecha_actualizacion      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT datos_empresa_singleton_chk CHECK (id = 1),
  CONSTRAINT datos_empresa_razon_social_chk CHECK (btrim(razon_social) <> ''),
  CONSTRAINT datos_empresa_cuit_chk CHECK (cuit IS NULL OR cuit ~ '^[0-9]{11}$')
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'datos_empresa_set_fecha_actualizacion'
  ) THEN
    CREATE TRIGGER datos_empresa_set_fecha_actualizacion
      BEFORE UPDATE ON datos_empresa
      FOR EACH ROW EXECUTE FUNCTION set_fecha_actualizacion();
  END IF;
END
$$;

INSERT INTO datos_empresa (id, razon_social)
VALUES (1, 'BASALTO')
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE datos_empresa IS
  'Datos fiscales de la empresa emisora (fila unica, id = 1) mostrados en la cabecera de comprobantes y editables desde Configuracion.';
