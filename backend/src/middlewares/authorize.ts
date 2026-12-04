/**
 * Autorizacion por modulo y accion (RBAC).
 *
 * ISO 27001 A.5.15 (control de acceso), A.8.2 (accesos privilegiados) y
 * A.8.3 (restriccion de acceso a la informacion).
 *
 * El modelo se apoya en el schema: roles -> roles_permisos -> permisos ->
 * modulos, con las banderas `lectura` y `escritura`. La decision es deny by
 * default: si el usuario no tiene un permiso explicito, no pasa.
 */
import type { RequestHandler } from 'express';

import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { Accion, Modulo } from '../types/auth.js';

export function authorize(modulo: Modulo, accion: Accion): RequestHandler {
  return (req, _res, next) => {
    const usuario = req.usuario;

    /* Defensa en profundidad: si alguien monta authorize sin authenticate
       delante, se corta aqui en lugar de dejar pasar la peticion. */
    if (!usuario) {
      return next(new UnauthorizedError());
    }

    const permiso = usuario.permisos.find((p) => p.modulo === modulo);
    const concedido = permiso ? permiso[accion] : false;

    if (!concedido) {
      /* Todo intento denegado se audita: es la evidencia que pide un auditor
         para demostrar que el control existe y funciona (A.8.15). */
      auditar({
        accion: 'permiso.denegado',
        idUsuario: usuario.idUsuario,
        entidad: modulo,
        resultado: 'fallo',
        ip: req.ip,
        userAgent: req.get('user-agent'),
        requestId: req.requestId,
        metadatos: { accionRequerida: accion, metodo: req.method, ruta: req.originalUrl },
      });
      return next(new ForbiddenError('No tiene permisos sobre este modulo'));
    }

    next();
  };
}

/**
 * Exige que el usuario sea agente interno.
 * Para operaciones que un usuario de cliente no debe ver nunca, como
 * reasignar tickets o leer comentarios internos.
 */
export const soloAgente: RequestHandler = (req, _res, next) => {
  if (!req.usuario) return next(new UnauthorizedError());
  if (!req.usuario.idAgente) {
    return next(new ForbiddenError('Operacion reservada a agentes internos'));
  }
  next();
};
