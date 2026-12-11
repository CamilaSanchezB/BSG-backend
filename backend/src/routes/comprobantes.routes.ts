/**
 * Rutas de comprobantes.
 *
 * Permiso `comprobantes`, que ya existia en el catalogo de modulos: lectura
 * para los dos GET, escritura para el POST y el PATCH.
 *
 * No hay DELETE y el PATCH toca un solo campo (`idArchivo`). Un comprobante
 * emitido es un documento: lo que corrige la plata emitida es otro
 * comprobante (NC, NCE, ND). Ver el servicio para el razonamiento completo.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { comprobantesController } from '../controllers/comprobantes.controller.js';
import {
  actualizarComprobanteBody,
  comprobanteIdParams,
  crearComprobanteBody,
  enviarComprobanteCorreoBody,
  listarComprobantesQuery,
} from '../schemas/comprobantes.schema.js';

export const comprobantesRouter = Router();

comprobantesRouter.use(authenticate);

comprobantesRouter.get(
  '/',
  authorize('comprobantes', 'lectura'),
  validate({ query: listarComprobantesQuery }),
  comprobantesController.listar,
);

comprobantesRouter.post(
  '/',
  authorize('comprobantes', 'escritura'),
  validate({ body: crearComprobanteBody }),
  comprobantesController.crear,
);

comprobantesRouter.get(
  '/:id',
  authorize('comprobantes', 'lectura'),
  validate({ params: comprobanteIdParams }),
  comprobantesController.obtener,
);

comprobantesRouter.patch(
  '/:id',
  authorize('comprobantes', 'escritura'),
  validate({ params: comprobanteIdParams, body: actualizarComprobanteBody }),
  comprobantesController.actualizar,
);

comprobantesRouter.post(
  '/:id/enviar-correo',
  authorize('comprobantes', 'escritura'),
  validate({ params: comprobanteIdParams, body: enviarComprobanteCorreoBody }),
  comprobantesController.enviarCorreo,
);
