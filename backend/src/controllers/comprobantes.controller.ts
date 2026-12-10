/** Controlador de comprobantes. */
import type { Request, RequestHandler, Response } from 'express';

import { comprobantesService } from '../services/comprobantes.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarComprobanteBody,
  ComprobanteIdParams,
  CrearComprobanteBody,
  ListarComprobantesQuery,
} from '../schemas/comprobantes.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const comprobantesController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarComprobantesQuery;

    res.status(200).json(
      await comprobantesService.listar(actorDe(req), {
        pagina: q.pagina,
        porPagina: q.porPagina,
        busqueda: q.busqueda,
        tipo: q.tipo,
        letra: q.letra,
        puntoVenta: q.puntoVenta,
        idPartner: q.idPartner,
        desde: q.desde,
        hasta: q.hasta,
        conArchivo: q.conArchivo,
      }),
    );
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as ComprobanteIdParams;
    res.status(200).json(await comprobantesService.obtener(actorDe(req), id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearComprobanteBody;

    const creado = await comprobantesService.crear(
      actorDe(req),
      {
        idPartner: body.idPartner,
        tipo: body.tipo,
        letra: body.letra,
        puntoVenta: body.puntoVenta,
        numero: body.numero,
        fechaEmision: body.fechaEmision,
        porcentajeDto: body.porcentajeDto,
        idArchivo: body.idArchivo,
        idListaPrecio: body.idListaPrecio,
        renglones: body.renglones,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res
      .status(201)
      .location(`/api/v1/comprobantes/${creado.idComprobante}`)
      .json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as ComprobanteIdParams;
    const body = req.body as ActualizarComprobanteBody;

    res.status(200).json(
      await comprobantesService.vincularArchivo(
        actorDe(req),
        id,
        { idArchivo: body.idArchivo, fechaActualizacion: body.fechaActualizacion },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,
};
