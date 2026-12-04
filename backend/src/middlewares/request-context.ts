/**
 * Identificador de correlacion por peticion.
 *
 * ISO 27001 A.8.15 / A.8.16: sin un id que atraviese todas las capas, un
 * incidente no se puede reconstruir. Cada log, cada evento de auditoria y
 * cada respuesta de error llevan el mismo requestId.
 */
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export const CABECERA_REQUEST_ID = 'x-request-id';

export const requestContext: RequestHandler = (req, res, next) => {
  /* Se acepta el id que venga del proxy/gateway para poder correlacionar de
     punta a punta, pero se valida el formato: es un valor que controla el
     cliente y termina en los logs (A.8.28, evitar inyeccion en el log). */
  const entrante = req.get(CABECERA_REQUEST_ID);
  const valido = entrante && /^[A-Za-z0-9_-]{8,64}$/.test(entrante);

  const requestId = valido ? entrante : randomUUID();

  req.requestId = requestId;
  res.setHeader(CABECERA_REQUEST_ID, requestId);

  next();
};

/**
 * IP real del cliente, necesaria para la auditoria.
 * Requiere `app.set('trust proxy', ...)` configurado acorde al despliegue:
 * confiar en X-Forwarded-For sin un proxy delante permite falsear la IP.
 */
export function ipCliente(req: { ip?: string | undefined }): string | undefined {
  return req.ip;
}
