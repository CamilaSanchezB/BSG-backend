/**
 * Rutas del ABM de tipos de partners.
 * Gobernadas por el modulo `partners`.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize, soloAgente } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { tiposPartnersController } from '../controllers/tipos-partners.controller.js';
import {
  actualizarTipoPartnerBody,
  crearTipoPartnerBody,
  listarTiposPartnersQuery,
  tipoPartnerIdParams,
} from '../schemas/tipos-partners.schema.js';

export const tiposPartnersRouter = Router();

tiposPartnersRouter.use(authenticate);

tiposPartnersRouter.get(
  '/',
  authorize('partners', 'lectura'),
  validate({ query: listarTiposPartnersQuery }),
  tiposPartnersController.listar,
);

tiposPartnersRouter.get(
  '/:id',
  authorize('partners', 'lectura'),
  validate({ params: tipoPartnerIdParams }),
  tiposPartnersController.obtener,
);

tiposPartnersRouter.post(
  '/',
  authorize('partners', 'escritura'),
  soloAgente,
  validate({ body: crearTipoPartnerBody }),
  tiposPartnersController.crear,
);

tiposPartnersRouter.patch(
  '/:id',
  authorize('partners', 'escritura'),
  soloAgente,
  validate({ params: tipoPartnerIdParams, body: actualizarTipoPartnerBody }),
  tiposPartnersController.actualizar,
);

tiposPartnersRouter.delete(
  '/:id',
  authorize('partners', 'escritura'),
  soloAgente,
  validate({ params: tipoPartnerIdParams }),
  tiposPartnersController.eliminar,
);
