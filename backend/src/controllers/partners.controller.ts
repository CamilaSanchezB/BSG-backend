/** Controlador de partners. */
import type { Request, RequestHandler, Response } from 'express';

import { partnersService } from '../services/partners.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarPartnerBody,
  ListarPartnersQuery,
  PartnerIdParams,
} from '../schemas/partners.schema.js';

function usuarioDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const partnersController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarPartnersQuery;

    const resultado = await partnersService.listar(usuarioDe(req), {
      pagina: q.pagina,
      porPagina: q.porPagina,
      busqueda: q.busqueda,
      clasificacion: q.clasificacion,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as PartnerIdParams;

    const partner = await partnersService.obtener(usuarioDe(req), id);

    res.status(200).json(partner);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as PartnerIdParams;
    const body = req.body as ActualizarPartnerBody;

    const partner = await partnersService.actualizar(
      usuarioDe(req),
      id,
      { idListaPrecio: body.idListaPrecio },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(partner);
  }) satisfies RequestHandler as RequestHandler,
};
