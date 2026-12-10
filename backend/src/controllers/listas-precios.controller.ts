/** Controlador de listas de precios (cabecera y detalle). */
import type { Request, RequestHandler, Response } from 'express';

import { listasPreciosService } from '../services/listas-precios.service.js';
import { listasPreciosDetalleService } from '../services/listas-precios-detalle.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarListaBody,
  AltaMasivaRenglonesBody,
  CrearListaBody,
  GuardarRenglonBody,
  ListaIdParams,
  ListarListasQuery,
  ListarRenglonesQuery,
  RenglonParams,
} from '../schemas/listas-precios.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const listasPreciosController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarListasQuery;

    res.status(200).json(
      await listasPreciosService.listar({
        pagina: q.pagina,
        porPagina: q.porPagina,
        busqueda: q.busqueda,
        clasificacion: q.clasificacion,
        activo: q.activo,
      }),
    );
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as ListaIdParams;
    res.status(200).json(await listasPreciosService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearListaBody;

    const creada = await listasPreciosService.crear(
      actorDe(req),
      {
        codigo: body.codigo,
        descripcion: body.descripcion,
        clasificacion: body.clasificacion,
        idListaBase: body.idListaBase,
        valorUm: body.valorUm,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res
      .status(201)
      .location(`/api/v1/listas-precios/${creada.idListaPrecio}`)
      .json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as ListaIdParams;
    const body = req.body as ActualizarListaBody;

    res.status(200).json(
      await listasPreciosService.actualizar(
        actorDe(req),
        id,
        {
          codigo: body.codigo,
          descripcion: body.descripcion,
          activo: body.activo,
          valorUm: body.valorUm,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,

  listarRenglones: (async (req, res: Response) => {
    const { id } = req.params as unknown as ListaIdParams;
    const q = req.query as unknown as ListarRenglonesQuery;

    res.status(200).json(
      await listasPreciosDetalleService.listar(id, {
        pagina: q.pagina,
        porPagina: q.porPagina,
        busqueda: q.busqueda,
        tipoPrecio: q.tipoPrecio,
        soloPropios: q.soloPropios,
      }),
    );
  }) satisfies RequestHandler as RequestHandler,

  altaMasivaRenglones: (async (req, res: Response) => {
    const { id } = req.params as unknown as ListaIdParams;
    const body = req.body as AltaMasivaRenglonesBody;

    res.status(200).json(
      await listasPreciosDetalleService.altaMasiva(
        actorDe(req),
        id,
        body.items,
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,

  guardarRenglon: (async (req, res: Response) => {
    const { id, idProducto } = req.params as unknown as RenglonParams;
    const body = req.body as GuardarRenglonBody;

    res.status(200).json(
      await listasPreciosDetalleService.guardar(
        actorDe(req),
        id,
        { idProducto, ...body },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,

  borrarRenglon: (async (req, res: Response) => {
    const { id, idProducto } = req.params as unknown as RenglonParams;

    res.status(200).json(
      await listasPreciosDetalleService.borrar(
        actorDe(req),
        id,
        idProducto,
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,
};
