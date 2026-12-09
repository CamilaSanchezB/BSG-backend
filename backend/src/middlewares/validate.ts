/**
 * Validacion de entrada con Zod.
 *
 * ISO 27001 A.8.28 (codificacion segura): toda entrada se valida en el borde
 * y el controlador recibe datos ya tipados. `strict()` en los esquemas hace
 * que un campo no declarado sea un error y no un dato que se cuela hacia una
 * actualizacion masiva.
 */
import type { RequestHandler } from 'express';
import { ZodError, type ZodIssue, type ZodTypeAny, type z } from 'zod';

import { BadRequestError } from '../utils/errors.js';

export interface EsquemasPeticion {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Codigos de error estables, pensados para que el cliente redacte el mensaje.
 *
 * El texto de Zod viene en ingles y cambia entre versiones de la libreria: un
 * frontend que lo muestre tal cual queda en ingles, y uno que lo compare por
 * string se rompe en la proxima actualizacion. El codigo es el contrato; el
 * texto queda como ayuda para depurar.
 */
export type CodigoValidacion =
  | 'requerido'
  | 'tipo_invalido'
  | 'min_longitud'
  | 'max_longitud'
  | 'min_valor'
  | 'max_valor'
  | 'uuid_invalido'
  | 'email_invalido'
  | 'formato_invalido'
  | 'valor_no_permitido'
  | 'campo_no_permitido'
  /* El cambio dejaria a quien lo pide sin la capacidad de deshacerlo. */
  | 'auto_bloqueo'
  /* Intento de conceder un permiso que quien lo pide no tiene. */
  | 'escalada_privilegio'
  | 'invalido';

export interface CampoInvalido {
  /** Ruta del campo, p. ej. "titulo" o "filtros.estado". */
  campo: string;
  /** Codigo estable: con esto el cliente arma el mensaje en su idioma. */
  codigo: CodigoValidacion;
  /** Texto original de Zod. Para depurar, no para mostrar al usuario. */
  problema: string;
  /** Limite incumplido, cuando aplica. */
  minimo?: number;
  maximo?: number;
  /** Valores admitidos, para enums y campos no permitidos. */
  opciones?: readonly string[];
}

function mapearIssue(issue: ZodIssue): CampoInvalido {
  const base = {
    campo: issue.path.join('.'),
    problema: issue.message,
  };

  switch (issue.code) {
    case 'invalid_type':
      /* Zod reporta un campo ausente como invalid_type con received
         'undefined'; para el cliente son dos casos distintos. */
      return issue.received === 'undefined'
        ? { ...base, codigo: 'requerido' }
        : { ...base, codigo: 'tipo_invalido' };

    case 'too_small':
      return issue.type === 'string'
        ? { ...base, codigo: 'min_longitud', minimo: Number(issue.minimum) }
        : { ...base, codigo: 'min_valor', minimo: Number(issue.minimum) };

    case 'too_big':
      return issue.type === 'string'
        ? { ...base, codigo: 'max_longitud', maximo: Number(issue.maximum) }
        : { ...base, codigo: 'max_valor', maximo: Number(issue.maximum) };

    case 'invalid_string':
      if (issue.validation === 'uuid') return { ...base, codigo: 'uuid_invalido' };
      if (issue.validation === 'email') return { ...base, codigo: 'email_invalido' };
      return { ...base, codigo: 'formato_invalido' };

    case 'invalid_enum_value':
      return {
        ...base,
        codigo: 'valor_no_permitido',
        opciones: issue.options.map(String),
      };

    case 'unrecognized_keys':
      /* El campo no viene en la ruta sino en `keys`: se nombra el primero
         para que el cliente sepa cual sobra.
         El filtro descarta solo el segmento vacio, NO los valores falsy: con
         `filter(Boolean)` el indice 0 de un array desaparecia —`0` es falsy—
         y un campo no permitido en el primer renglon salia como
         "renglones.totalSinIva" en vez de "renglones.0.totalSinIva". El
         cliente necesita el indice para saber donde pintar el error. */
      return {
        ...base,
        campo: [...issue.path, issue.keys[0] ?? '']
          .filter((segmento) => segmento !== '')
          .join('.'),
        codigo: 'campo_no_permitido',
        opciones: issue.keys,
      };

    default:
      return { ...base, codigo: 'invalido' };
  }
}

/**
 * Reemplaza body/query/params por su version validada y parseada.
 * Devuelve 400 con la lista de campos invalidos, sin incluir el valor
 * recibido: podria ser un dato personal o una credencial, y terminaria en el
 * log del cliente (A.8.12).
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
        return next(new BadRequestError('Datos de entrada invalidos', err.issues.map(mapearIssue)));
      }
      next(err);
    }
  };
}

/** Azucar para inferir el tipo del body ya validado dentro del controlador. */
export type Validado<T extends ZodTypeAny> = z.infer<T>;
