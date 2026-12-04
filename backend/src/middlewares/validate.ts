/**
 * Validacion de entrada con Zod.
 *
 * ISO 27001 A.8.28 (codificacion segura): toda entrada se valida en el borde
 * y el controlador recibe datos ya tipados. `strict()` en los esquemas hace
 * que un campo no declarado sea un error y no un dato que se cuela hacia una
 * actualizacion masiva.
 */
import type { RequestHandler } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';

import { BadRequestError } from '../utils/errors.js';

export interface EsquemasPeticion {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Reemplaza body/query/params por su version validada y parseada.
 * Devuelve 400 con la lista de campos invalidos, sin exponer el valor
 * recibido (podria ser un dato personal que terminaria en el log del cliente).
 */
export function validate(esquemas: EsquemasPeticion): RequestHandler {
  return (req, _res, next) => {
    try {
      if (esquemas.params) req.params = esquemas.params.parse(req.params);
      if (esquemas.query) {
        /* req.query es un getter en Express 5: no se puede asignar directo. */
        Object.defineProperty(req, 'query', {
          value: esquemas.query.parse(req.query),
          configurable: true,
          enumerable: true,
          writable: true,
        });
      }
      if (esquemas.body) req.body = esquemas.body.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const campos = err.issues.map((i) => ({
          campo: i.path.join('.'),
          problema: i.message,
        }));
        return next(new BadRequestError('Datos de entrada invalidos', campos));
      }
      next(err);
    }
  };
}

/** Azucar para inferir el tipo del body ya validado dentro del controlador. */
export type Validado<T extends ZodTypeAny> = z.infer<T>;
