/**
 * Rutas del catalogo de areas.
 *
 * Lectura: cualquier usuario autenticado (los usuarios de cliente necesitan
 * listar las areas activas para elegir una al crear tickets; los agentes y
 * administradores para tickets y usuarios).
 *
 * Escritura (alta/edicion/baja): requiere `usuarios:escritura` (administracion),
 * nunca `tickets:escritura` porque los usuarios de cliente tambien tienen
 * escritura de tickets.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { areasController } from '../controllers/areas.controller.js';
import {
  actualizarAreaBody,
  areaIdParams,
  crearAreaBody,
  listarAreasQuery,
} from '../schemas/areas.schema.js';

export const areasRouter = Router();

areasRouter.use(authenticate);

areasRouter.get(
  '/',
  validate({ query: listarAreasQuery }),
  areasController.listar,
);

areasRouter.post(
  '/',
  authorize('usuarios', 'escritura'),
  validate({ body: crearAreaBody }),
  areasController.crear,
);

areasRouter.get(
  '/:id',
  validate({ params: areaIdParams }),
  areasController.obtener,
);

areasRouter.patch(
  '/:id',
  authorize('usuarios', 'escritura'),
  validate({ params: areaIdParams, body: actualizarAreaBody }),
  areasController.actualizar,
);

areasRouter.delete(
  '/:id',
  authorize('usuarios', 'escritura'),
  validate({ params: areaIdParams }),
  areasController.eliminar,
);
