/** Controlador del ABM de roles. */
import type { Request, RequestHandler, Response } from 'express';

import { rolesService } from '../services/roles.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarRolBody,
  CrearRolBody,
  RolIdParams,
} from '../schemas/roles.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const rolesController = {
  listar: (async (_req, res: Response) => {
    res.status(200).json(await rolesService.listar());
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as RolIdParams;
    res.status(200).json(await rolesService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearRolBody;

    const creado = await rolesService.crear(
      actorDe(req),
      { nombre: body.nombre, descripcion: body.descripcion, permisos: body.permisos },
      { ip: req.ip, requestId: req.requestId },
    );

    /* Solo el id, igual que POST /tickets y POST /usuarios: el panel navega a
       la ficha y la lee de ahi. */
    res.status(201).location(`/api/v1/roles/${creado.idRol}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as RolIdParams;
    const body = req.body as ActualizarRolBody;

    const actualizado = await rolesService.actualizar(
      actorDe(req),
      id,
      {
        descripcion: body.descripcion,
        permisos: body.permisos,
        fechaActualizacion: body.fechaActualizacion,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  eliminar: (async (req, res: Response) => {
    const { id } = req.params as unknown as RolIdParams;

    await rolesService.eliminar(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });

    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
