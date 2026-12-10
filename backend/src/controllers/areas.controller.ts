/** Controlador del catalogo de areas. */
import type { Request, RequestHandler, Response } from 'express';

import { areasService } from '../services/areas.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarAreaBody,
  AreaIdParams,
  CrearAreaBody,
  ListarAreasQuery,
} from '../schemas/areas.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const areasController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarAreasQuery;
    res.status(200).json(await areasService.listar(q.soloActivas));
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as AreaIdParams;
    res.status(200).json(await areasService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearAreaBody;
    const creado = await areasService.crear(
      actorDe(req),
      {
        nombre: body.nombre,
        descripcion: body.descripcion,
        orden: body.orden,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).location(`/api/v1/areas/${creado.idArea}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as AreaIdParams;
    const body = req.body as ActualizarAreaBody;
    const actualizada = await areasService.actualizar(
      actorDe(req),
      id,
      {
        nombre: body.nombre,
        descripcion: body.descripcion,
        orden: body.orden,
        activo: body.activo,
        fechaActualizacion: body.fechaActualizacion,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(actualizada);
  }) satisfies RequestHandler as RequestHandler,

  eliminar: (async (req, res: Response) => {
    const { id } = req.params as unknown as AreaIdParams;
    await areasService.eliminar(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
