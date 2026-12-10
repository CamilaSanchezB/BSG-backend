/** Controlador de partners. */
import type { Request, RequestHandler, Response } from 'express';

import { partnersService } from '../services/partners.service.js';
import { facturacionRecurrenteService } from '../services/facturacion-recurrente.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarPartnerBody,
  CrearPartnerBody,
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

    const activo = q.activo === 'todos' ? 'todos' : q.activo === 'true';

    const resultado = await partnersService.listar(usuarioDe(req), {
      pagina: q.pagina,
      porPagina: q.porPagina,
      busqueda: q.busqueda,
      clasificacion: q.clasificacion,
      activo,
      idTipoPartner: q.idTipoPartner,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as PartnerIdParams;
    const partner = await partnersService.obtener(usuarioDe(req), id);
    res.status(200).json(partner);
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearPartnerBody;

    const creado = await partnersService.crear(
      usuarioDe(req),
      {
        codigo: body.codigo,
        razonSocial: body.razonSocial,
        clasificacion: body.clasificacion,
        idTipoPartner: body.idTipoPartner,
        idListaPrecio: body.idListaPrecio,
        cuit: body.cuit,
        telefono: body.telefono,
        mail: body.mail,
        condicionIva: body.condicionIva,
        origen: body.origen,
        potencial: body.potencial,
        detalle: body.detalle,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).location(`/api/v1/partners/${creado.idCliente}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as PartnerIdParams;
    const body = req.body as ActualizarPartnerBody;

    const partner = await partnersService.actualizar(
      usuarioDe(req),
      id,
      {
        razonSocial: body.razonSocial,
        idTipoPartner: body.idTipoPartner,
        idListaPrecio: body.idListaPrecio,
        cuit: body.cuit,
        telefono: body.telefono,
        mail: body.mail,
        condicionIva: body.condicionIva,
        origen: body.origen,
        idUsuarioContacto: body.idUsuarioContacto,
        potencial: body.potencial,
        activo: body.activo,
        detalle: body.detalle,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(partner);
  }) satisfies RequestHandler as RequestHandler,

  eliminar: (async (req, res: Response) => {
    const { id } = req.params as unknown as PartnerIdParams;
    await partnersService.eliminar(usuarioDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  ejecutarFacturacionRecurrente: (async (req, res: Response) => {
    const resultado = await facturacionRecurrenteService.ejecutarPendientes(usuarioDe(req), {
      ip: req.ip,
      requestId: req.requestId,
    });
    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,
};
