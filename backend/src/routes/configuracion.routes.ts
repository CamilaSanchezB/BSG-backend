/**
 * Rutas de Configuracion.
 *
 * Namespace propio porque la seccion va a crecer con otros modulos, pero el
 * permiso de cada rama es el del modulo que configura: configurar
 * comprobantes es administrar comprobantes. Mismo criterio que roles, que los
 * gobierna `usuarios`.
 *
 * No hay POST ni DELETE de tipos: las filas son una por valor del enum
 * `tipo_comprobante`, asi que agregar o quitar una no es una operacion de
 * pantalla sino una migracion del enum.
 *
 * Tampoco hay POST ni DELETE de series: se crean solas en el primer alta de
 * la serie —nadie tiene que "abrirla" antes de facturar— y borrar una que ya
 * emitio comprobantes dejaria su numeracion sin memoria. Para dejar de usar
 * una, `PATCH { activa: false }`.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { configuracionComprobantesController } from '../controllers/configuracion-comprobantes.controller.js';
import { configuracionEmpresaController } from '../controllers/configuracion-empresa.controller.js';
import {
  actualizarSerieBody,
  actualizarTipoBody,
  serieIdParams,
  tipoParams,
} from '../schemas/configuracion-comprobantes.schema.js';
import { actualizarDatosEmpresaBody } from '../schemas/configuracion-empresa.schema.js';

export const configuracionRouter = Router();

configuracionRouter.use(authenticate);

configuracionRouter.get(
  '/empresa',
  authorize('comprobantes', 'lectura'),
  configuracionEmpresaController.obtener,
);

configuracionRouter.patch(
  '/empresa',
  authorize('comprobantes', 'escritura'),
  validate({ body: actualizarDatosEmpresaBody }),
  configuracionEmpresaController.actualizar,
);

configuracionRouter.get(
  '/comprobantes/tipos',
  authorize('comprobantes', 'lectura'),
  configuracionComprobantesController.listarTipos,
);

configuracionRouter.patch(
  '/comprobantes/tipos/:tipo',
  authorize('comprobantes', 'escritura'),
  validate({ params: tipoParams, body: actualizarTipoBody }),
  configuracionComprobantesController.actualizarTipo,
);

configuracionRouter.get(
  '/comprobantes/series',
  authorize('comprobantes', 'lectura'),
  configuracionComprobantesController.listarSeries,
);

configuracionRouter.patch(
  '/comprobantes/series/:id',
  authorize('comprobantes', 'escritura'),
  validate({ params: serieIdParams, body: actualizarSerieBody }),
  configuracionComprobantesController.actualizarSerie,
);
