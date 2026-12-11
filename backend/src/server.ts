/**
 * Punto de entrada.
 *
 * Secuencia de arranque: primero la base (y el tunel), despues se escucha.
 * Al reves, el balanceador mandaria trafico a un proceso que todavia no puede
 * atenderlo.
 *
 * ISO 27001 A.5.29 / A.8.14 (continuidad): el apagado ordenado deja que las
 * peticiones en vuelo terminen antes de cortar, para no dejar transacciones a
 * medio camino.
 */
import type { Server } from 'node:http';

import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { crearApp } from './app.js';
import { closeDb, initDb } from './config/db.js';
import { initAlmacenamiento } from './config/almacenamiento.js';
import { archivosService } from './services/archivos.service.js';
import { facturacionRecurrenteService } from './services/facturacion-recurrente.service.js';
import {
  debeSincronizarAlArranque,
  msHastaProximaEjecucion,
  tipoCambioSyncService,
} from './services/tipo-cambio-sync.service.js';

const TIEMPO_APAGADO_MS = 15_000;

/**
 * Limpieza de los archivos subidos y nunca vinculados.
 *
 * Es la contrapartida de la subida en dos pasos: si alguien elige archivos y
 * abandona el formulario, quedan en disco sin vinculo. Corre dentro del
 * proceso porque es barato y no justifica un planificador aparte.
 *
 * Con mas de una instancia esto corre N veces, lo cual es inofensivo (el
 * borrado es idempotente) pero desprolijo: ahi conviene moverlo a un job
 * unico.
 */
const LIMPIEZA_CADA_MS = 60 * 60 * 1000;

function programarLimpieza(): NodeJS.Timeout {
  const tarea = (): void => {
    archivosService.limpiarPendientes().catch((err: unknown) => {
      logger.warn({ err }, 'fallo la limpieza de archivos pendientes');
    });
  };

  /* Una pasada al arrancar: si el proceso estuvo caido, los vencidos de ese
     rato se limpian sin esperar la primera hora. */
  tarea();

  const temporizador = setInterval(tarea, LIMPIEZA_CADA_MS);
  /* unref: un temporizador activo no debe impedir que el proceso termine. */
  temporizador.unref();
  return temporizador;
}

function programarFacturacionRecurrente(): NodeJS.Timeout {
  const tarea = (): void => {
    facturacionRecurrenteService.ejecutarPendientes().catch((err: unknown) => {
      logger.warn({ err }, 'fallo la ejecucion automatica de facturacion recurrente');
    });
  };

  /* Una pasada al arrancar para emitir abonos vencidos si el servidor estuvo detenido. */
  tarea();

  const temporizador = setInterval(tarea, LIMPIEZA_CADA_MS);
  temporizador.unref();
  return temporizador;
}

/**
 * Carga la cotizacion del dolar oficial (DolarAPI) una vez por dia a las 08:00
 * hora Argentina. Si el servidor arranca despues de las 08:00 y todavia no hay
 * cotizacion cargada para hoy, la trae en el arranque sin pisar cargas previas.
 */
function programarSincronizacionDolar(): () => void {
  if (!env.DOLAR_SYNC_ENABLED) {
    logger.info('sincronizacion automatica del dolar oficial desactivada por configuracion');
    return () => {};
  }

  let temporizador: NodeJS.Timeout | null = null;
  let detenido = false;

  const ejecutar = (): void => {
    tipoCambioSyncService.sincronizarDolarOficialHoy({ forzar: false }).catch((err: unknown) => {
      logger.warn({ err }, 'fallo la sincronizacion automatica del dolar oficial');
    });
  };

  const agendarSiguiente = (): void => {
    if (detenido) return;
    const esperaMs = msHastaProximaEjecucion(new Date(), env.DOLAR_SYNC_HORA, env.DOLAR_SYNC_TZ);
    logger.info(
      {
        horaObjetivo: `${String(env.DOLAR_SYNC_HORA).padStart(2, '0')}:00`,
        zonaHoraria: env.DOLAR_SYNC_TZ,
        proximaEjecucionEnMin: Math.round(esperaMs / 60_000),
      },
      'proxima sincronizacion del dolar oficial programada',
    );
    temporizador = setTimeout(() => {
      ejecutar();
      agendarSiguiente();
    }, esperaMs);
    temporizador.unref();
  };

  if (debeSincronizarAlArranque(new Date(), env.DOLAR_SYNC_HORA, env.DOLAR_SYNC_TZ)) {
    ejecutar();
  }
  agendarSiguiente();

  return () => {
    detenido = true;
    if (temporizador) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  };
}

async function main(): Promise<void> {
  await initDb();
  await initAlmacenamiento();

  const app = crearApp();

  const servidor: Server = app.listen(env.PORT, () => {
    logger.info({ puerto: env.PORT, entorno: env.NODE_ENV }, 'API escuchando');
  });

  /* Sin este manejador, un fallo al abrir el puerto se propaga como
     uncaughtException y termina en el apagado ordenado, que sale con 0: el
     proceso parece haber terminado bien cuando en realidad nunca arranco.
     Un servidor que no puede escuchar tiene que salir con codigo distinto de
     cero para que el orquestador lo reinicie o avise. */
  servidor.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      logger.fatal(
        { puerto: env.PORT },
        'el puerto ya esta en uso: hay otro proceso escuchando ahi',
      );
    } else {
      logger.fatal({ err }, 'error del servidor HTTP');
    }
    process.exit(1);
  });

  /* Cierra conexiones keep-alive ociosas al apagar: sin esto, el proceso
     espera el timeout completo de cada socket inactivo. */
  servidor.keepAliveTimeout = 65_000;
  servidor.headersTimeout = 66_000;

  const limpieza = programarLimpieza();
  const facturacionRecurrente = programarFacturacionRecurrente();
  const detenerSincronizacionDolar = programarSincronizacionDolar();

  let apagando = false;

  const apagar = async (senal: string): Promise<void> => {
    if (apagando) return;
    apagando = true;
    logger.info({ senal }, 'apagado ordenado iniciado');

    /* Red de seguridad: si algo queda colgado, se fuerza la salida en lugar
       de dejar el proceso zombi ocupando el puerto. */
    const forzar = setTimeout(() => {
      logger.error('el apagado ordenado excedio el plazo: se fuerza la salida');
      process.exit(1);
    }, TIEMPO_APAGADO_MS);
    forzar.unref();

    clearInterval(limpieza);
    clearInterval(facturacionRecurrente);
    detenerSincronizacionDolar();

    try {
      await new Promise<void>((resolve, reject) => {
        servidor.close((err) => (err ? reject(err) : resolve()));
      });
      await closeDb();
      clearTimeout(forzar);
      logger.info('apagado completo');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'error durante el apagado');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void apagar('SIGTERM'));
  process.on('SIGINT', () => void apagar('SIGINT'));

  /* Un error no capturado deja el proceso en estado desconocido: se registra
     y se sale para que el orquestador lo reemplace por una instancia sana. */
  process.on('unhandledRejection', (razon) => {
    logger.fatal({ razon }, 'promesa rechazada sin manejar');
    void apagar('unhandledRejection');
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'excepcion no capturada');
    void apagar('uncaughtException');
  });
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'fallo el arranque');
  process.exit(1);
});
