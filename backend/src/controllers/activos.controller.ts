/** Controlador HTTP del modulo de control de activos. */
import type { Request, RequestHandler, Response } from 'express';

import { activosService } from '../services/activos.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarActivoBody,
  ActualizarCategoriaBody,
  ActualizarMantenimientoBody,
  ActualizarUbicacionBody,
  CrearActivoBody,
  CrearCategoriaBody,
  CrearImputacionBody,
  CrearMantenimientoBody,
  CrearUbicacionBody,
  GuardarConfigQrBody,
  ListarActivosQuery,
  ListarImputacionesQuery,
  ListarMantenimientosQuery,
} from '../schemas/activos.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const activosController = {
  resumen: (async (req, res: Response) => {
    res.status(200).json(await activosService.resumen(actorDe(req)));
  }) satisfies RequestHandler as RequestHandler,

  // Categorias
  listarCategorias: (async (req, res: Response) => {
    const q = req.query as unknown as { soloActivas?: boolean };
    res.status(200).json({ items: await activosService.listarCategorias(q.soloActivas) });
  }) satisfies RequestHandler as RequestHandler,

  crearCategoria: (async (req, res: Response) => {
    const creada = await activosService.crearCategoria(
      actorDe(req),
      req.body as CrearCategoriaBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizarCategoria: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    const actualizada = await activosService.actualizarCategoria(
      actorDe(req),
      id,
      req.body as ActualizarCategoriaBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  // Ubicaciones
  listarUbicaciones: (async (req, res: Response) => {
    const q = req.query as unknown as { soloActivas?: boolean };
    res.status(200).json({ items: await activosService.listarUbicaciones(q.soloActivas) });
  }) satisfies RequestHandler as RequestHandler,

  crearUbicacion: (async (req, res: Response) => {
    const creada = await activosService.crearUbicacion(
      actorDe(req),
      req.body as CrearUbicacionBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizarUbicacion: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    const actualizada = await activosService.actualizarUbicacion(
      actorDe(req),
      id,
      req.body as ActualizarUbicacionBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  // Configuracion QR por partner y default Basalto
  listarConfigQr: (async (req, res: Response) => {
    res.status(200).json({ items: await activosService.listarConfiguracionesQr(actorDe(req)) });
  }) satisfies RequestHandler as RequestHandler,

  guardarConfigQrDefault: (async (req, res: Response) => {
    const guardada = await activosService.guardarConfigQr(
      actorDe(req),
      null,
      req.body as GuardarConfigQrBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(guardada);
  }) satisfies RequestHandler as RequestHandler,

  guardarConfigQrPartner: (async (req, res: Response) => {
    const { idPartner } = req.params as unknown as { idPartner: string };
    const guardada = await activosService.guardarConfigQr(
      actorDe(req),
      idPartner,
      req.body as GuardarConfigQrBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(guardada);
  }) satisfies RequestHandler as RequestHandler,

  eliminarConfigQrPartner: (async (req, res: Response) => {
    const { idPartner } = req.params as unknown as { idPartner: string };
    await activosService.eliminarConfigQrPartner(actorDe(req), idPartner, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  // Mantenimientos y reparaciones
  listarMantenimientos: (async (req, res: Response) => {
    const q = req.query as unknown as ListarMantenimientosQuery;
    res.status(200).json(await activosService.listarMantenimientos(actorDe(req), q));
  }) satisfies RequestHandler as RequestHandler,

  crearMantenimiento: (async (req, res: Response) => {
    const creado = await activosService.crearMantenimiento(
      actorDe(req),
      req.body as CrearMantenimientoBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizarMantenimiento: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    const actualizado = await activosService.actualizarMantenimiento(
      actorDe(req),
      id,
      req.body as ActualizarMantenimientoBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  eliminarMantenimiento: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    await activosService.eliminarMantenimiento(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  // Imputaciones
  listarImputaciones: (async (req, res: Response) => {
    const q = req.query as unknown as ListarImputacionesQuery;
    res.status(200).json(await activosService.listarImputaciones(actorDe(req), q));
  }) satisfies RequestHandler as RequestHandler,

  crearImputacion: (async (req, res: Response) => {
    const creada = await activosService.crearImputacion(
      actorDe(req),
      req.body as CrearImputacionBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  // Activos (ABM)
  siguienteCodigo: (async (req, res: Response) => {
    const q = req.query as unknown as { idCategoria?: string };
    res.status(200).json(await activosService.siguienteCodigo(q.idCategoria));
  }) satisfies RequestHandler as RequestHandler,

  listarActivos: (async (req, res: Response) => {
    const q = req.query as unknown as ListarActivosQuery;
    res.status(200).json(await activosService.listarActivos(actorDe(req), q));
  }) satisfies RequestHandler as RequestHandler,

  obtenerActivo: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    res.status(200).json(await activosService.obtenerActivo(actorDe(req), id));
  }) satisfies RequestHandler as RequestHandler,

  crearActivo: (async (req, res: Response) => {
    const creado = await activosService.crearActivo(
      actorDe(req),
      req.body as CrearActivoBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).location(`/api/v1/activos/${creado.idActivo}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizarActivo: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    const actualizado = await activosService.actualizarActivo(
      actorDe(req),
      id,
      req.body as ActualizarActivoBody,
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  darDeBajaActivo: (async (req, res: Response) => {
    const { id } = req.params as unknown as { id: string };
    await activosService.darDeBajaActivo(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
