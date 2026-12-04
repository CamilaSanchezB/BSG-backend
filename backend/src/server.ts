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

const TIEMPO_APAGADO_MS = 15_000;

async function main(): Promise<void> {
  await initDb();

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
