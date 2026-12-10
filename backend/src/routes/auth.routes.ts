/**
 * Rutas de autenticacion.
 *
 * El limitador estricto va ANTES de validate: un atacante que manda basura
 * tambien debe consumir cupo, si no el rate limit se esquiva mandando
 * cuerpos invalidos (A.8.5).
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { validate } from '../middlewares/validate.js';
import { limitadorAuth } from '../middlewares/rate-limit.js';
import { authController } from '../controllers/auth.controller.js';
import { loginBody, solicitarRestablecimientoBody } from '../schemas/auth.schema.js';
import { usuariosController } from '../controllers/usuarios.controller.js';
import { canjearInvitacionBody, tokenParams } from '../schemas/usuarios.schema.js';

export const authRouter = Router();

authRouter.post('/login', limitadorAuth, validate({ body: loginBody }), authController.login);

/* Sin `authenticate`: justamente se llama cuando NO hay access token (al
   arrancar la app o tras un 401). La credencial es la cookie HttpOnly.
   Lo cubre el limitador general de la app; no lleva el estricto de /auth
   porque el frontend lo invoca legitimamente en cada recarga y en cada
   pestana nueva. */
authRouter.post('/refresh', authController.refrescar);

authRouter.get('/yo', authenticate, authController.yo);

authRouter.post('/logout', authenticate, authController.logout);

/* --- Invitaciones: publicas a proposito ------------------------------------
   Se llaman cuando el usuario todavia NO tiene credencial, asi que no puede
   haber `authenticate`: la credencial de estas rutas ES el token de un solo
   uso. Llevan el limitador estricto de /auth porque un token es adivinable
   en teoria, y sin limite se podria intentar en volumen. */

authRouter.post(
  '/restablecer-contrasena',
  limitadorAuth,
  validate({ body: solicitarRestablecimientoBody }),
  usuariosController.solicitarRestablecimientoPublico,
);

authRouter.get(
  '/invitacion/:token',
  limitadorAuth,
  validate({ params: tokenParams }),
  usuariosController.validarInvitacion,
);

authRouter.post(
  '/invitacion/canjear',
  limitadorAuth,
  validate({ body: canjearInvitacionBody }),
  usuariosController.canjearInvitacion,
);
