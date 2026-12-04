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

authRouter.get('/yo', authenticate, authController.yo);

authRouter.post('/logout', authenticate, authController.logout);
