/**
 * Rutas del modulo partners.
 *
 * Misma cadena que el resto: authenticate -> authorize -> validate -> controller.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { partnersController } from '../controllers/partners.controller.js';
import {
  actualizarPartnerBody,
  listarPartnersQuery,
  partnerIdParams,
} from '../schemas/partners.schema.js';

export const partnersRouter = Router();

partnersRouter.use(authenticate);

partnersRouter.get(
  '/',
  authorize('partners', 'lectura'),
  validate({ query: listarPartnersQuery }),
  partnersController.listar,
);

partnersRouter.get(
  '/:id',
  authorize('partners', 'lectura'),
  validate({ params: partnerIdParams }),
  partnersController.obtener,
);

partnersRouter.patch(
  '/:id',
  authorize('partners', 'escritura'),
  validate({ params: partnerIdParams, body: actualizarPartnerBody }),
  partnersController.actualizar,
);
