/** Controlador del ABM de tipos de partners. */
import type { Request, RequestHandler, Response } from 'express';

import { tiposPartnersService } from '../services/tipos-partners.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarTipoPartnerBody,
  CrearTipoPartnerBody,
  ListarTiposPartnersQuery,
  TipoPartnerIdParams,
} from '../schemas/tipos-partners.schema.js';

function usuarioDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const tiposPartnersController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarTiposPartnersQuery;
    res.status(200).json(await tiposPartnersService.listar(q.soloActivos));
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as TipoPartnerIdParams;
    res.status(200).json(await tiposPartnersService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearTipoPartnerBody;
    const creado = await tiposPartnersService.crear(
      usuarioDe(req),
      {
        codigo: body.codigo,
        descripcion: body.descripcion,
        activo: body.activo,
        generaFacturaRecurrente: body.generaFacturaRecurrente,
        esquemaCampos: body.esquemaCampos,
      },
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(201).location(`/api/v1/tipos-partners/${creado.idTipoPartner}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as TipoPartnerIdParams;
    const body = req.body as ActualizarTipoPartnerBody;
    const actualizado = await tiposPartnersService.actualizar(
      usuarioDe(req),
      id,
      {
        codigo: body.codigo,
        descripcion: body.descripcion,
        activo: body.activo,
        generaFacturaRecurrente: body.generaFacturaRecurrente,
        esquemaCampos: body.esquemaCampos,
      },
      { ip: req.ip, requestId: req.requestId },
    );
    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  eliminar: (async (req, res: Response) => {
    const { id } = req.params as unknown as TipoPartnerIdParams;
    await tiposPartnersService.eliminar(usuarioDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
