/**
 * Rutas del modulo de cuentas, cajas e imputacion de gastos.
 *
 * Modulo exclusivo de back office (solo agentes internos con permiso `cuentas`).
 */
import { Router } from 'express';

import { cuentasController } from '../controllers/cuentas.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize, soloAgente } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  actualizarCajaBody,
  actualizarCategoriaBody,
  actualizarConfiguracionFinancieraBody,
  actualizarCuentaBody,
  actualizarMovimientoBody,
  crearCategoriaBody,
  crearCuentaBody,
  crearMovimientoBody,
  fechaTipoCambioParams,
  guardarTipoCambioBody,
  idParams,
  listarCatalogoQuery,
  listarCategoriasQuery,
  listarComprobantesImputablesQuery,
  listarMovimientosQuery,
  listarTiposCambioQuery,
  resumenQuery,
} from '../schemas/cuentas.schema.js';

export const cuentasRouter = Router();

cuentasRouter.use(authenticate, soloAgente);

// Resumen 12 meses + saldos de cajas + monotributo
cuentasRouter.get(
  '/resumen',
  authorize('cuentas', 'lectura'),
  validate({ query: resumenQuery }),
  cuentasController.resumen,
);

// Configuracion financiera
cuentasRouter.get(
  '/configuracion',
  authorize('cuentas', 'lectura'),
  cuentasController.obtenerConfiguracion,
);

cuentasRouter.patch(
  '/configuracion',
  authorize('cuentas', 'escritura'),
  validate({ body: actualizarConfiguracionFinancieraBody }),
  cuentasController.actualizarConfiguracion,
);

// Cajas (bancarizada ARS, efectivo ARS, caja USD)
cuentasRouter.get(
  '/cajas',
  authorize('cuentas', 'lectura'),
  cuentasController.listarCajas,
);

cuentasRouter.patch(
  '/cajas/:id',
  authorize('cuentas', 'escritura'),
  validate({ params: idParams, body: actualizarCajaBody }),
  cuentasController.actualizarCaja,
);

// Catalogo de cuentas de imputacion (Basalto, Personal dueno, proyectos, etc.)
cuentasRouter.get(
  '/catalogo',
  authorize('cuentas', 'lectura'),
  validate({ query: listarCatalogoQuery }),
  cuentasController.listarCuentas,
);

cuentasRouter.post(
  '/catalogo',
  authorize('cuentas', 'escritura'),
  validate({ body: crearCuentaBody }),
  cuentasController.crearCuenta,
);

cuentasRouter.patch(
  '/catalogo/:id',
  authorize('cuentas', 'escritura'),
  validate({ params: idParams, body: actualizarCuentaBody }),
  cuentasController.actualizarCuenta,
);

// Categorias (ingreso, egreso, personal)
cuentasRouter.get(
  '/categorias',
  authorize('cuentas', 'lectura'),
  validate({ query: listarCategoriasQuery }),
  cuentasController.listarCategorias,
);

cuentasRouter.post(
  '/categorias',
  authorize('cuentas', 'escritura'),
  validate({ body: crearCategoriaBody }),
  cuentasController.crearCategoria,
);

cuentasRouter.patch(
  '/categorias/:id',
  authorize('cuentas', 'escritura'),
  validate({ params: idParams, body: actualizarCategoriaBody }),
  cuentasController.actualizarCategoria,
);

// Comprobantes imputables
cuentasRouter.get(
  '/comprobantes-imputables',
  authorize('cuentas', 'lectura'),
  validate({ query: listarComprobantesImputablesQuery }),
  cuentasController.listarComprobantesImputables,
);

// Movimientos financieros (gastos libres, imputacion de comprobantes, retiros, pases)
cuentasRouter.get(
  '/movimientos',
  authorize('cuentas', 'lectura'),
  validate({ query: listarMovimientosQuery }),
  cuentasController.listarMovimientos,
);

cuentasRouter.post(
  '/movimientos',
  authorize('cuentas', 'escritura'),
  validate({ body: crearMovimientoBody }),
  cuentasController.crearMovimiento,
);

cuentasRouter.get(
  '/movimientos/:id',
  authorize('cuentas', 'lectura'),
  validate({ params: idParams }),
  cuentasController.obtenerMovimiento,
);

cuentasRouter.patch(
  '/movimientos/:id',
  authorize('cuentas', 'escritura'),
  validate({ params: idParams, body: actualizarMovimientoBody }),
  cuentasController.actualizarMovimiento,
);

cuentasRouter.delete(
  '/movimientos/:id',
  authorize('cuentas', 'escritura'),
  validate({ params: idParams }),
  cuentasController.eliminarMovimiento,
);

// Calendario de tipo de cambio (USD -> ARS)
cuentasRouter.get(
  '/tipos-cambio',
  authorize('cuentas', 'lectura'),
  validate({ query: listarTiposCambioQuery }),
  cuentasController.listarTiposCambio,
);

cuentasRouter.post(
  '/tipos-cambio/sincronizar-oficial',
  authorize('cuentas', 'escritura'),
  cuentasController.sincronizarDolarOficial,
);

cuentasRouter.put(
  '/tipos-cambio/:fecha',
  authorize('cuentas', 'escritura'),
  validate({ params: fechaTipoCambioParams, body: guardarTipoCambioBody }),
  cuentasController.guardarTipoCambio,
);

cuentasRouter.delete(
  '/tipos-cambio/:fecha',
  authorize('cuentas', 'escritura'),
  validate({ params: fechaTipoCambioParams }),
  cuentasController.eliminarTipoCambio,
);
