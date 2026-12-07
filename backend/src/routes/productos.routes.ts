/**
 * Rutas de productos y de unidades de medida.
 *
 * No hay DELETE de productos a proposito: `detalle_comprobantes` es RESTRICT
 * (un producto facturado no se puede borrar) y `productos_listas_precios` es
 * CASCADE (borrarlo se llevaria todos sus precios historicos sin preguntar).
 * La baja es logica, con `PATCH { activo: false }`.
 *
 * Las unidades comparten el permiso de `productos`: administrar el catalogo
 * de unidades es parte de administrar productos, y no tiene sentido que sean
 * dos permisos distintos.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { productosController, unidadesController } from '../controllers/productos.controller.js';
import {
  actualizarProductoBody,
  actualizarUnidadBody,
  crearProductoBody,
  crearUnidadBody,
  listarProductosQuery,
  listarUnidadesQuery,
  productoIdParams,
  unidadIdParams,
} from '../schemas/productos.schema.js';

export const productosRouter = Router();

productosRouter.use(authenticate);

productosRouter.get(
  '/',
  authorize('productos', 'lectura'),
  validate({ query: listarProductosQuery }),
  productosController.listar,
);

productosRouter.post(
  '/',
  authorize('productos', 'escritura'),
  validate({ body: crearProductoBody }),
  productosController.crear,
);

productosRouter.get(
  '/:id',
  authorize('productos', 'lectura'),
  validate({ params: productoIdParams }),
  productosController.obtener,
);

productosRouter.patch(
  '/:id',
  authorize('productos', 'escritura'),
  validate({ params: productoIdParams, body: actualizarProductoBody }),
  productosController.actualizar,
);

// --- Unidades de medida ----------------------------------------------------

export const unidadesRouter = Router();

unidadesRouter.use(authenticate);

unidadesRouter.get(
  '/',
  authorize('productos', 'lectura'),
  validate({ query: listarUnidadesQuery }),
  unidadesController.listar,
);

unidadesRouter.post(
  '/',
  authorize('productos', 'escritura'),
  validate({ body: crearUnidadBody }),
  unidadesController.crear,
);

unidadesRouter.get(
  '/:id',
  authorize('productos', 'lectura'),
  validate({ params: unidadIdParams }),
  unidadesController.obtener,
);

unidadesRouter.patch(
  '/:id',
  authorize('productos', 'escritura'),
  validate({ params: unidadIdParams, body: actualizarUnidadBody }),
  unidadesController.actualizar,
);

unidadesRouter.delete(
  '/:id',
  authorize('productos', 'escritura'),
  validate({ params: unidadIdParams }),
  unidadesController.eliminar,
);
