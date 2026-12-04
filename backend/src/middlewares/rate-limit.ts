/**
 * Limites de tasa.
 *
 * ISO 27001 A.8.6 (gestion de capacidad) y A.8.5: un endpoint de login sin
 * limite es una invitacion al credential stuffing. El limite de /auth es
 * mucho mas estricto que el general y cuenta solo los intentos fallidos.
 *
 * Nota de despliegue: el almacen por defecto es en memoria, por proceso. Con
 * mas de una instancia hace falta un store compartido (Redis) para que el
 * limite sea real.
 */
import rateLimit from 'express-rate-limit';

import { env } from '../config/env.js';

/**
 * Agrupa cada IPv6 por su /64.
 *
 * Un atacante con un prefijo IPv6 tiene billones de direcciones: contar por
 * IP exacta haria que el limite no sirva para nada. Es lo que hace el
 * ipKeyGenerator de la libreria, reimplementado aqui porque la version 7.5.1
 * no lo exporta.
 */
function normalizarIp(ip: string | undefined): string {
  if (!ip) return 'sin-ip';
  /* ::ffff:1.2.3.4 es una IPv4 mapeada: se trata como IPv4. */
  const limpia = ip.startsWith('::ffff:') ? ip.slice('::ffff:'.length) : ip;
  if (!limpia.includes(':')) return limpia;
  const grupos = limpia.split(':').slice(0, 4);
  return `${grupos.join(':')}::/64`;
}

const respuesta = {
  error: {
    codigo: 'DEMASIADAS_SOLICITUDES',
    mensaje: 'Demasiadas solicitudes. Intente mas tarde.',
  },
};

/** Limite general de la API. */
export const limitadorGeneral = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MIN * 60_000,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: respuesta,
});

/** Limite estricto para autenticacion. */
export const limitadorAuth = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MIN * 60_000,
  limit: env.RATE_LIMIT_AUTH_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: respuesta,
  /* Un login exitoso no consume cupo: el limite castiga el intento fallido,
     no al usuario legitimo que se reconecta. */
  skipSuccessfulRequests: true,
  /* Se agrupa por IP + email para que un atacante no agote el cupo de una
     cuenta ajena desde otra IP. */
  keyGenerator: (req): string => {
    const cuerpo = req.body as { email?: unknown } | undefined;
    const email = typeof cuerpo?.email === 'string' ? cuerpo.email.toLowerCase() : 'sin-email';
    return `${normalizarIp(req.ip)}:${email}`;
  },
});
