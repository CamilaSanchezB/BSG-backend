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
import { loginBody } from '../schemas/auth.schema.js';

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
