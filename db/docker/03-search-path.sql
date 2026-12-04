-- =====================================================================
-- BASALTO · Ajustes de comodidad para el contenedor de desarrollo.
-- Se ejecuta una sola vez, en la inicializacion del volumen.
-- No forma parte del schema: no aplicar en produccion sin revisar.
-- =====================================================================

-- Deja `basalto` en el search_path por defecto de la base, para que los
-- clientes graficos (HeidiSQL, DBeaver, pgAdmin) y las consultas sueltas
-- encuentren las tablas sin escribir el prefijo "basalto.".
ALTER DATABASE basalto SET search_path TO basalto, public;

-- El rol de la aplicacion es el dueno del schema, pero lo dejamos
-- explicito para cuando se agreguen roles adicionales.
GRANT USAGE ON SCHEMA basalto TO PUBLIC;
