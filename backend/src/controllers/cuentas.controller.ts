/** Controlador HTTP del modulo de cuentas, cajas e imputacion de gastos. */
import type { Request, RequestHandler, Response } from 'express';

import type {
  ActualizarCajaBody,
  ActualizarCategoriaBody,
  ActualizarConfiguracionFinancieraBody,
  ActualizarCuentaBody,
  ActualizarMovimientoBody,
  CrearCategoriaBody,
  CrearCuentaBody,
  CrearMovimientoBody,
  FechaTipoCambioParams,
  GuardarTipoCambioBody,
  IdParams,
  ListarCatalogoQuery,
  ListarCategoriasQuery,
  ListarComprobantesImputablesQuery,
  ListarMovimientosQuery,
  ListarTiposCambioQuery,
  ResumenQuery,
} from '../schemas/cuentas.schema.js';
import { cuentasService } from '../services/cuentas.service.js';
import { tipoCambioSyncService } from '../services/tipo-cambio-sync.service.js';
import { auditar } from '../utils/audit.js';
import { UnauthorizedError } from '../utils/errors.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const cuentasController = {
  resumen: (async (req, res: Response) => {
    const q = req.query as unknown as ResumenQuery;
    res.status(200).json(await cuentasService.obtenerResumen(q.mesInicio));
  }) satisfies RequestHandler as RequestHandler,

  obtenerConfiguracion: (async (_req, res: Response) => {
    res.status(200).json(await cuentasService.obtenerConfiguracion());
  }) satisfies RequestHandler as RequestHandler,

  actualizarConfiguracion: (async (req, res: Response) => {
    const body = req.body as ActualizarConfiguracionFinancieraBody;
    const actualizada = await cuentasService.actualizarConfiguracion(actorDe(req), body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  listarCajas: (async (_req, res: Response) => {
    res.status(200).json(await cuentasService.listarCajas());
  }) satisfies RequestHandler as RequestHandler,

  actualizarCaja: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    const body = req.body as ActualizarCajaBody;
    const actualizada = await cuentasService.actualizarCaja(actorDe(req), id, body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  listarCuentas: (async (req, res: Response) => {
    const q = req.query as unknown as ListarCatalogoQuery;
    res.status(200).json(await cuentasService.listarCuentas(q.soloActivas));
  }) satisfies RequestHandler as RequestHandler,

  crearCuenta: (async (req, res: Response) => {
    const body = req.body as CrearCuentaBody;
    const creada = await cuentasService.crearCuenta(actorDe(req), body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).location(`/api/v1/cuentas/catalogo/${creada.idCuenta}`).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizarCuenta: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    const body = req.body as ActualizarCuentaBody;
    const actualizada = await cuentasService.actualizarCuenta(actorDe(req), id, body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  listarCategorias: (async (req, res: Response) => {
    const q = req.query as unknown as ListarCategoriasQuery;
    res.status(200).json(await cuentasService.listarCategorias(q.ambito, q.soloActivas));
  }) satisfies RequestHandler as RequestHandler,

  crearCategoria: (async (req, res: Response) => {
    const body = req.body as CrearCategoriaBody;
    const creada = await cuentasService.crearCategoria(actorDe(req), body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(201).location(`/api/v1/cuentas/categorias/${creada.idCategoria}`).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizarCategoria: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    const body = req.body as ActualizarCategoriaBody;
    const actualizada = await cuentasService.actualizarCategoria(actorDe(req), id, body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  listarMovimientos: (async (req, res: Response) => {
    const q = req.query as unknown as ListarMovimientosQuery;
    res.status(200).json(await cuentasService.listarMovimientos(q));
  }) satisfies RequestHandler as RequestHandler,

  obtenerMovimiento: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    res.status(200).json(await cuentasService.obtenerMovimiento(id));
  }) satisfies RequestHandler as RequestHandler,

  crearMovimiento: (async (req, res: Response) => {
    const body = req.body as CrearMovimientoBody;
    const creado = await cuentasService.crearMovimiento(actorDe(req), body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res
      .status(201)
      .location(`/api/v1/cuentas/movimientos/${creado.idMovimiento}`)
      .json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizarMovimiento: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    const body = req.body as ActualizarMovimientoBody;
    const actualizado = await cuentasService.actualizarMovimiento(actorDe(req), id, body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  eliminarMovimiento: (async (req, res: Response) => {
    const { id } = req.params as unknown as IdParams;
    await cuentasService.eliminarMovimiento(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  listarComprobantesImputables: (async (req, res: Response) => {
    const q = req.query as unknown as ListarComprobantesImputablesQuery;
    res.status(200).json(await cuentasService.listarComprobantesImputables(q));
  }) satisfies RequestHandler as RequestHandler,

  listarTiposCambio: (async (req, res: Response) => {
    const q = req.query as unknown as ListarTiposCambioQuery;
    res.status(200).json(await cuentasService.listarTiposCambio(q));
  }) satisfies RequestHandler as RequestHandler,

  guardarTipoCambio: (async (req, res: Response) => {
    const { fecha } = req.params as unknown as FechaTipoCambioParams;
    const body = req.body as GuardarTipoCambioBody;
    const guardado = await cuentasService.guardarTipoCambio(actorDe(req), fecha, body, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(guardado);
  }) satisfies RequestHandler as RequestHandler,

  eliminarTipoCambio: (async (req, res: Response) => {
    const { fecha } = req.params as unknown as FechaTipoCambioParams;
    await cuentasService.eliminarTipoCambio(actorDe(req), fecha, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  sincronizarDolarOficial: (async (req, res: Response) => {
    const actor = actorDe(req);
    const resultado = await tipoCambioSyncService.sincronizarDolarOficialHoy({ forzar: true });
    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_cambio',
      idEntidad: resultado.fecha,
      resultado: 'exito',
      ip: req.ip,
      requestId: req.requestId,
      metadatos: {
        fuente: 'dolarapi_oficial',
        fecha: resultado.fecha,
        valor: resultado.registro.valor,
      },
    });
    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,
};
