/**
 * Rutas del modulo agentes.
 *
 * `soloAgente` ademas del permiso de modulo: la nomina interna no es algo que
 * un usuario de cliente deba poder enumerar, aunque tenga lectura sobre
 * tickets. Es minimizacion de exposicion (A.8.3): un usuario de cliente
 * recibe 403 aca, no una lista vacia.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize, soloAgente } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { agentesController } from '../controllers/agentes.controller.js';
import { listarAgentesQuery } from '../schemas/agentes.schema.js';

export const agentesRouter = Router();

agentesRouter.use(authenticate);

agentesRouter.get(
  '/',
  authorize('tickets', 'lectura'),
  soloAgente,
  validate({ query: listarAgentesQuery }),
  agentesController.listar,
);
