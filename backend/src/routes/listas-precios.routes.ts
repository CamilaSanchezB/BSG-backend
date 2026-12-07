/**
 * Rutas de listas de precios.
 *
 * Permiso `precios`, que ya existia en el catalogo de modulos.
 *
 * No hay DELETE a proposito: `productos_listas_precios` es CASCADE (borrar
 * una lista se lleva todos sus precios) y `partners.id_lista_precio` es
 * RESTRICT (una lista asignada a un partner daria un error de base crudo).
 * La baja es logica, con PATCH { activo: false }.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { listasPreciosController } from '../controllers/listas-precios.controller.js';
import {
  actualizarListaBody,
  crearListaBody,
  listaIdParams,
  listarListasQuery,
} from '../schemas/listas-precios.schema.js';

export const listasPreciosRouter = Router();

listasPreciosRouter.use(authenticate);

listasPreciosRouter.get(
  '/',
  authorize('precios', 'lectura'),
  validate({ query: listarListasQuery }),
  listasPreciosController.listar,
);

listasPreciosRouter.post(
  '/',
  authorize('precios', 'escritura'),
  validate({ body: crearListaBody }),
  listasPreciosController.crear,
);

listasPreciosRouter.get(
  '/:id',
  authorize('precios', 'lectura'),
  validate({ params: listaIdParams }),
  listasPreciosController.obtener,
);

listasPreciosRouter.patch(
  '/:id',
  authorize('precios', 'escritura'),
  validate({ params: listaIdParams, body: actualizarListaBody }),
  listasPreciosController.actualizar,
);
