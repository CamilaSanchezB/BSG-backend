/**
 * Rutas de listas de precios (cabecera y detalle).
 *
 * Permiso `precios`, que ya existia en el catalogo de modulos.
 *
 * No hay DELETE de cabecera a proposito: `productos_listas_precios` es CASCADE
 * (borrar una lista se lleva todos sus precios) y `partners.id_lista_precio` es
 * RESTRICT (una lista asignada a un partner daria un error de base crudo).
 * La baja de una lista es logica, con PATCH { activo: false }.
 *
 * Si hay DELETE de un renglon del detalle (`/:id/productos/:idProducto`): borra
 * la fila PROPIA de esa lista; si la base tiene precio para ese producto, la
 * lista vuelve a heredarlo.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { listasPreciosController } from '../controllers/listas-precios.controller.js';
import {
  actualizarListaBody,
  altaMasivaRenglonesBody,
  crearListaBody,
  guardarRenglonBody,
  listaIdParams,
  listarListasQuery,
  listarRenglonesQuery,
  renglonParams,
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

/* --- Detalle: vinculacion con productos --- */

listasPreciosRouter.get(
  '/:id/productos',
  authorize('precios', 'lectura'),
  validate({ params: listaIdParams, query: listarRenglonesQuery }),
  listasPreciosController.listarRenglones,
);

listasPreciosRouter.post(
  '/:id/productos',
  authorize('precios', 'escritura'),
  validate({ params: listaIdParams, body: altaMasivaRenglonesBody }),
  listasPreciosController.altaMasivaRenglones,
);

listasPreciosRouter.put(
  '/:id/productos/:idProducto',
  authorize('precios', 'escritura'),
  validate({ params: renglonParams, body: guardarRenglonBody }),
  listasPreciosController.guardarRenglon,
);

listasPreciosRouter.delete(
  '/:id/productos/:idProducto',
  authorize('precios', 'escritura'),
  validate({ params: renglonParams }),
  listasPreciosController.borrarRenglon,
);
