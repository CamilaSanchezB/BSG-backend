/**
 * Manejador de errores central y 404.
 *
 * ISO 27001 A.8.28 (codificacion segura): la respuesta al cliente nunca
 * incluye stack traces, SQL, nombres de tabla ni el mensaje crudo de un error
 * inesperado. Todo eso va al log del servidor, correlacionado por requestId.
 */
import type { ErrorRequestHandler, RequestHandler } from 'express';

import { logger } from '../utils/logger.js';
import { esAppError } from '../utils/errors.js';
import { isProduction } from '../config/env.js';

const log = logger.child({ modulo: 'http' });

interface CuerpoError {
  error: {
    codigo: string;
    mensaje: string;
    requestId: string;
    campos?: unknown;
  };
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      codigo: 'NO_ENCONTRADO',
      mensaje: 'Ruta no encontrada',
      requestId: req.requestId,
    },
  } satisfies CuerpoError);
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = req.requestId ?? 'desconocido';

  if (esAppError(err)) {
    /* Error esperado del dominio: se registra en warn, sin ruido de stack. */
    log.warn(
      {
        requestId,
        codigo: err.codigo,
        status: err.status,
        ruta: `${req.method} ${req.originalUrl}`,
        idUsuario: req.usuario?.idUsuario ?? null,
        detalleInterno: err.detalleInterno,
      },
      err.message,
    );

    const cuerpo: CuerpoError = {
      error: { codigo: err.codigo, mensaje: err.message, requestId },
    };
    /* La lista de campos si es util para el cliente; el resto del detalle
       interno, no.
       Se expone en 400 (validacion) y en 403: un 403 llega al usuario como un
       texto fijo, asi que `campos[].codigo` es lo unico que le permite al
       cliente distinguir "no tenes permiso" de "no podes quitarte esto". */
    if (
      (err.status === 400 || err.status === 403) &&
      Array.isArray(err.detalleInterno)
    ) {
      cuerpo.error.campos = err.detalleInterno;
    }

    res.status(err.status).json(cuerpo);
    return;
  }

  /* Error no previsto: se registra completo del lado servidor. */
  log.error(
    {
      requestId,
      err: err instanceof Error ? { mensaje: err.message, stack: err.stack } : err,
      ruta: `${req.method} ${req.originalUrl}`,
      idUsuario: req.usuario?.idUsuario ?? null,
    },
    'error no controlado',
  );

  res.status(500).json({
    error: {
      codigo: 'ERROR_INTERNO',
      /* En produccion, mensaje generico. El requestId le permite al usuario
         reportarlo y a soporte encontrar el log exacto. */
      mensaje: isProduction
        ? 'Error interno del servidor'
        : err instanceof Error
          ? err.message
          : 'Error interno del servidor',
      requestId,
    },
  } satisfies CuerpoError);
};
