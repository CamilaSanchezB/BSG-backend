/**
 * Logger de la aplicacion.
 *
 * ISO 27001 A.8.15 (registro de eventos): formato estructurado (JSON) para
 * que los logs sean consultables y correlacionables por un SIEM.
 * ISO 27001 A.8.12 (prevencion de fuga de datos): la lista `redact` evita que
 * credenciales, tokens o datos personales terminen escritos en claro. Es la
 * fuga mas comun y la mas facil de evitar.
 */
import pino from 'pino';

import { env, isProduction } from '../config/env.js';

/**
 * Rutas que nunca deben aparecer en un log.
 * Ante la duda, agregar: un campo redactado de mas no cuesta nada.
 */
export const RUTAS_REDACTADAS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  'password',
  'contrasena',
  'contrasena_hash',
  'contrasenaHash',
  'token',
  'accessToken',
  'refreshToken',
  'jwt',
  'secret',
  'authorization',
  'cuit',
  'privateKey',
  'passphrase',
  '*.password',
  '*.contrasena',
  '*.token',
  '*.secret',
];

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: RUTAS_REDACTADAS,
    censor: '[REDACTADO]',
  },
  /* Marca de tiempo ISO-8601 en UTC: imprescindible para correlacionar
     eventos entre servicios (A.8.17, sincronizacion de relojes). */
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  base: {
    servicio: 'bsg-backend',
    entorno: env.NODE_ENV,
  },
  /* En desarrollo se prioriza legibilidad; en produccion, JSON crudo para
     que lo ingiera el agente de logs sin transformaciones. */
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
        },
      }),
});
