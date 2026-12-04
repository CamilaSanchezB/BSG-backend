/**
 * Autenticacion por JWT portador (Bearer).
 *
 * ISO 27001 A.8.5 (autenticacion segura) y A.5.17 (informacion de
 * autenticacion). Puntos deliberados de este middleware:
 *
 *   - Se fija el algoritmo esperado. Sin `algorithms`, un atacante puede
 *     presentar un token con alg=none o alg=HS256 firmado con la clave
 *     publica y jsonwebtoken lo aceptaria.
 *   - Se valida `typ`: un refresh token no sirve para acceder a la API.
 *   - La identidad y los permisos se recargan del repositorio, no se leen del
 *     token: si se revoca un rol, el efecto es inmediato y no espera a que
 *     expire el JWT.
 */
import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';

import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { AccessTokenPayload } from '../types/auth.js';
import { authService } from '../services/auth.service.js';

const ALGORITMO = 'HS256' as const;

/* exactOptionalPropertyTypes rechaza `string | undefined` en expiresIn; el
   env ya garantiza que estos valores existen. */
type Vigencia = NonNullable<jwt.SignOptions['expiresIn']>;
const EMISOR = 'bsg-backend';
const AUDIENCIA = 'bsg-frontend';

export function firmarAccessToken(payload: Omit<AccessTokenPayload, 'typ'>): string {
  return jwt.sign({ ...payload, typ: 'access' } satisfies AccessTokenPayload, env.JWT_SECRET, {
    algorithm: ALGORITMO,
    issuer: EMISOR,
    audience: AUDIENCIA,
    expiresIn: env.JWT_ACCESS_TTL as Vigencia,
  });
}

export function firmarRefreshToken(payload: Omit<AccessTokenPayload, 'typ'>): string {
  return jwt.sign({ ...payload, typ: 'refresh' } satisfies AccessTokenPayload, env.JWT_SECRET, {
    algorithm: ALGORITMO,
    issuer: EMISOR,
    audience: AUDIENCIA,
    expiresIn: env.JWT_REFRESH_TTL as Vigencia,
  });
}

/**
 * Verifica un refresh token y devuelve su payload.
 *
 * Mismas defensas que el access token: algoritmo fijado, emisor y audiencia
 * validados, y chequeo de `typ` para que un access token no sirva como
 * refresh (ni al reves).
 */
export function verificarRefreshToken(token: string): AccessTokenPayload {
  let payload: AccessTokenPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [ALGORITMO],
      issuer: EMISOR,
      audience: AUDIENCIA,
    }) as AccessTokenPayload;
  } catch {
    throw new UnauthorizedError('Sesion expirada');
  }

  if (payload.typ !== 'refresh') {
    throw new UnauthorizedError('Sesion expirada');
  }

  return payload;
}

function extraerToken(cabecera: string | undefined): string {
  if (!cabecera?.startsWith('Bearer ')) {
    throw new UnauthorizedError('Falta la cabecera Authorization: Bearer <token>');
  }
  const token = cabecera.slice('Bearer '.length).trim();
  if (!token) throw new UnauthorizedError('Token vacio');
  return token;
}

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const token = extraerToken(req.get('authorization'));

    let payload: AccessTokenPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, {
        algorithms: [ALGORITMO],
        issuer: EMISOR,
        audience: AUDIENCIA,
      }) as AccessTokenPayload;
    } catch {
      /* Mensaje unico para token expirado, mal firmado o malformado: no se
         le da al atacante informacion sobre por que fallo. */
      throw new UnauthorizedError('Token invalido o expirado');
    }

    if (payload.typ !== 'access') {
      throw new UnauthorizedError('El token no es de acceso');
    }

    /* Recarga desde la base: refleja de inmediato bajas y cambios de rol. */
    const usuario = await authService.cargarUsuarioAutenticado(payload.sub);

    if (!usuario) {
      auditar({
        accion: 'permiso.denegado',
        idUsuario: payload.sub,
        resultado: 'fallo',
        ip: req.ip,
        requestId: req.requestId,
        metadatos: { motivo: 'usuario inexistente o desactivado' },
      });
      throw new UnauthorizedError('Token invalido o expirado');
    }

    req.usuario = usuario;
    next();
  } catch (err) {
    next(err);
  }
};
