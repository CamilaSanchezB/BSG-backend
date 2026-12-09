-- =====================================================================
-- Migracion 009 · los nombres de FCE y NCE
--
-- La usuaria confirmo los nueve nombres. Dos del seed de la 007 estaban mal,
-- y son los dos que yo habia inferido leyendo la letra `E` del enum como
-- Exportacion:
--
--     FCE   Factura de credito electronica    (decia "Factura de exportacion")
--     NCE   Nota de credito electronica       (decia "Nota de credito de exportacion")
--
-- Es el regimen de Factura de Credito Electronica MiPyME (ley 27440), no
-- comprobantes de exportacion. La lectura correcta era la del frontend, no la
-- mia: la `E` del enum de LETRAS es Exportacion, pero la de estos dos TIPOS
-- es Electronica, y una no implica la otra.
--
-- Los signos no cambian: `FCE` sigue sumando y `NCE` restando, porque eso no
-- depende de cual de las dos lecturas sea la correcta.
--
-- EL UPDATE VA CONDICIONADO AL VALOR VIEJO, y eso ahora importa mas que
-- antes: desde esta misma entrega `descripcion` es editable desde la pantalla
-- de Configuracion. Si alguien ya le puso otro nombre, esta migracion no se
-- lo pisa.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/009-nombres-fce-nce.sql db:/tmp/m9.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m9.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

UPDATE tipos_comprobantes
   SET descripcion = 'Factura de credito electronica'
 WHERE tipo = 'FCE'
   AND descripcion = 'Factura de exportacion';

UPDATE tipos_comprobantes
   SET descripcion = 'Nota de credito electronica'
 WHERE tipo = 'NCE'
   AND descripcion = 'Nota de credito de exportacion';

-- ---------------------------------------------------------------------
-- Verificacion: los nueve nombres como los confirmo la usuaria
-- ---------------------------------------------------------------------
SELECT tipo, descripcion, signo
  FROM tipos_comprobantes
 ORDER BY orden;
