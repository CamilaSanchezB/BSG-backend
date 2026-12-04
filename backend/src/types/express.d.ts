/**
 * Extensiones del tipo Request de Express.
 * Declarar esto aqui evita los `as any` repartidos por los middlewares.
 */
import type { UsuarioAutenticado } from './auth.js';

declare global {
  namespace Express {
    interface Request {
      /** Id de correlacion; lo asigna el middleware requestContext. */
      requestId: string;
      /** Presente solo despues de pasar por `authenticate`. */
      usuario?: UsuarioAutenticado;
    }
  }
}

export {};
