-- =====================================================================
-- Migracion 008 · el remito no mueve el saldo del partner
--
-- Correccion de un valor que la migracion 007 sembro mal: `R` (Remito) quedo
-- con `signo = 'suma'` y tiene que ser `'neutro'`. Lo pregunto la sesion del
-- frontend y tiene razon.
--
-- POR QUE 'suma' ESTA MAL, y no es una cuestion de gusto. Un remito documenta
-- el movimiento de mercaderia, no una deuda: lo que crea la cuenta a cobrar es
-- la factura. Si el remito sumara al saldo y despues la factura que factura
-- esa misma mercaderia tambien sumara, el saldo del partner contaria la misma
-- entrega DOS VECES. El signo 'neutro' no es "no sabemos": es exactamente lo
-- que un remito le hace al saldo.
--
-- Mismo caso que el presupuesto, que ya estaba en 'neutro' por la misma razon.
--
-- POR QUE UNA MIGRACION NUEVA Y NO EDITAR LA 007. La 007 ya se aplico, y el
-- proyecto no tiene un registro de migraciones aplicadas: quien ya la corrio
-- no la va a volver a correr, asi que una correccion escondida ahi adentro no
-- llegaria a su base. Las migraciones aplicadas no se reescriben.
--
-- El UPDATE va condicionado a que el valor siga siendo el equivocado, asi que
-- re-aplicar esto no toca nada y tampoco pisaria una decision distinta que
-- alguien haya tomado por fuera.
--
-- Idempotente: se puede aplicar varias veces.
--
--   docker compose cp db/migraciones/008-remito-signo-neutro.sql db:/tmp/m8.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/m8.sql
-- =====================================================================

SET client_encoding = 'UTF8';
SET search_path TO basalto, public;

UPDATE tipos_comprobantes
   SET signo = 'neutro'
 WHERE tipo = 'R'
   AND signo = 'suma';

-- ---------------------------------------------------------------------
-- Verificacion: que tipos mueven el saldo y en que direccion
-- ---------------------------------------------------------------------
SELECT signo, string_agg(tipo::text, ', ' ORDER BY orden) AS tipos
  FROM tipos_comprobantes
 GROUP BY signo
 ORDER BY signo;
