/**
 * Rutas del modulo de control de activos.
 *
 * Todas requieren sesion autenticada (`authenticate`) y permisos del modulo
 * `activos` (`lectura` o `escritura`). Las rutas especificas se declaran antes
 * de `/:id` para evitar colisiones de parametros.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { activosController } from '../controllers/activos.controller.js';
import {
  activoIdParams,
  actualizarActivoBody,
  actualizarCategoriaBody,
  actualizarMantenimientoBody,
  actualizarUbicacionBody,
  crearActivoBody,
  crearCategoriaBody,
  crearImputacionBody,
  crearMantenimientoBody,
  crearUbicacionBody,
  guardarConfigQrBody,
  listarActivosQuery,
  listarCatalogoQuery,
  listarImputacionesQuery,
  listarMantenimientosQuery,
  partnerIdParams,
  siguienteCodigoQuery,
} from '../schemas/activos.schema.js';

export const activosRouter = Router();

activosRouter.use(authenticate);

// Resumen KPI
activosRouter.get('/resumen', authorize('activos', 'lectura'), activosController.resumen);

// Siguiente codigo sugerido
activosRouter.get(
  '/siguiente-codigo',
  authorize('activos', 'lectura'),
  validate({ query: siguienteCodigoQuery }),
  activosController.siguienteCodigo,
);

// Categorias
activosRouter.get(
  '/categorias',
  authorize('activos', 'lectura'),
  validate({ query: listarCatalogoQuery }),
  activosController.listarCategorias,
);
activosRouter.post(
  '/categorias',
  authorize('activos', 'escritura'),
  validate({ body: crearCategoriaBody }),
  activosController.crearCategoria,
);
activosRouter.patch(
  '/categorias/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams, body: actualizarCategoriaBody }),
  activosController.actualizarCategoria,
);

// Ubicaciones
activosRouter.get(
  '/ubicaciones',
  authorize('activos', 'lectura'),
  validate({ query: listarCatalogoQuery }),
  activosController.listarUbicaciones,
);
activosRouter.post(
  '/ubicaciones',
  authorize('activos', 'escritura'),
  validate({ body: crearUbicacionBody }),
  activosController.crearUbicacion,
);
activosRouter.patch(
  '/ubicaciones/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams, body: actualizarUbicacionBody }),
  activosController.actualizarUbicacion,
);

// Configuracion QR por partner (y default Basalto)
activosRouter.get('/qr-config', authorize('activos', 'lectura'), activosController.listarConfigQr);
activosRouter.put(
  '/qr-config/default',
  authorize('activos', 'escritura'),
  validate({ body: guardarConfigQrBody }),
  activosController.guardarConfigQrDefault,
);
activosRouter.put(
  '/qr-config/partner/:idPartner',
  authorize('activos', 'escritura'),
  validate({ params: partnerIdParams, body: guardarConfigQrBody }),
  activosController.guardarConfigQrPartner,
);
activosRouter.delete(
  '/qr-config/partner/:idPartner',
  authorize('activos', 'escritura'),
  validate({ params: partnerIdParams }),
  activosController.eliminarConfigQrPartner,
);

// Mantenimientos y reparaciones
activosRouter.get(
  '/mantenimientos',
  authorize('activos', 'lectura'),
  validate({ query: listarMantenimientosQuery }),
  activosController.listarMantenimientos,
);
activosRouter.post(
  '/mantenimientos',
  authorize('activos', 'escritura'),
  validate({ body: crearMantenimientoBody }),
  activosController.crearMantenimiento,
);
activosRouter.patch(
  '/mantenimientos/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams, body: actualizarMantenimientoBody }),
  activosController.actualizarMantenimiento,
);
activosRouter.delete(
  '/mantenimientos/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams }),
  activosController.eliminarMantenimiento,
);

// Imputaciones (historico con comentarios y fotos)
activosRouter.get(
  '/imputaciones',
  authorize('activos', 'lectura'),
  validate({ query: listarImputacionesQuery }),
  activosController.listarImputaciones,
);
activosRouter.post(
  '/imputaciones',
  authorize('activos', 'escritura'),
  validate({ body: crearImputacionBody }),
  activosController.crearImputacion,
);

// Activos (ABM principal)
activosRouter.get(
  '/',
  authorize('activos', 'lectura'),
  validate({ query: listarActivosQuery }),
  activosController.listarActivos,
);
activosRouter.post(
  '/',
  authorize('activos', 'escritura'),
  validate({ body: crearActivoBody }),
  activosController.crearActivo,
);
activosRouter.get(
  '/:id',
  authorize('activos', 'lectura'),
  validate({ params: activoIdParams }),
  activosController.obtenerActivo,
);
activosRouter.patch(
  '/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams, body: actualizarActivoBody }),
  activosController.actualizarActivo,
);
activosRouter.delete(
  '/:id',
  authorize('activos', 'escritura'),
  validate({ params: activoIdParams }),
  activosController.darDeBajaActivo,
);
