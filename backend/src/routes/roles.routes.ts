/**
 * Rutas del ABM de roles.
 *
 * El permiso es el del modulo `usuarios`: administrar roles ES administrar
 * accesos, y no tiene sentido que sean dos permisos distintos. Quien no
 * administra usuarios no tiene por que conocer ni tocar la grilla de roles.
 *
 * El control fino —no conceder lo que no tenes, no dejarte sin acceso— vive
 * en el servicio, porque depende de los permisos del actor y de la matriz que
 * manda, no de la ruta.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { rolesController } from '../controllers/roles.controller.js';
import {
  actualizarRolBody,
  crearRolBody,
  rolIdParams,
} from '../schemas/roles.schema.js';

export const rolesRouter = Router();

rolesRouter.use(authenticate);

rolesRouter.get('/', authorize('usuarios', 'lectura'), rolesController.listar);

rolesRouter.post(
  '/',
  authorize('usuarios', 'escritura'),
  validate({ body: crearRolBody }),
  rolesController.crear,
);

rolesRouter.get(
  '/:id',
  authorize('usuarios', 'lectura'),
  validate({ params: rolIdParams }),
  rolesController.obtener,
);

rolesRouter.patch(
  '/:id',
  authorize('usuarios', 'escritura'),
  validate({ params: rolIdParams, body: actualizarRolBody }),
  rolesController.actualizar,
);

rolesRouter.delete(
  '/:id',
  authorize('usuarios', 'escritura'),
  validate({ params: rolIdParams }),
  rolesController.eliminar,
);
