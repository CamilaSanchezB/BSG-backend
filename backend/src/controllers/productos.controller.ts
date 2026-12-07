/** Controladores de productos y de unidades de medida. */
import type { Request, RequestHandler, Response } from 'express';

import { productosService, unidadesService } from '../services/productos.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarProductoBody,
  ActualizarUnidadBody,
  CrearProductoBody,
  CrearUnidadBody,
  ListarProductosQuery,
  ListarUnidadesQuery,
  ProductoIdParams,
  UnidadIdParams,
} from '../schemas/productos.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const productosController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarProductosQuery;

    res.status(200).json(
      await productosService.listar({
        pagina: q.pagina,
        porPagina: q.porPagina,
        busqueda: q.busqueda,
        activo: q.activo,
        tipo: q.tipo,
        compra: q.compra,
        venta: q.venta,
        inventario: q.inventario,
      }),
    );
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as ProductoIdParams;
    res.status(200).json(await productosService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearProductoBody;

    const creado = await productosService.crear(
      actorDe(req),
      {
        codigo: body.codigo,
        descripcion: body.descripcion,
        tipo: body.tipo,
        idUnidadMedida: body.idUnidadMedida,
        compra: body.compra,
        venta: body.venta,
        inventario: body.inventario,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).location(`/api/v1/productos/${creado.idProducto}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as ProductoIdParams;
    const body = req.body as ActualizarProductoBody;

    res.status(200).json(
      await productosService.actualizar(
        actorDe(req),
        id,
        {
          codigo: body.codigo,
          descripcion: body.descripcion,
          tipo: body.tipo,
          idUnidadMedida: body.idUnidadMedida,
          activo: body.activo,
          compra: body.compra,
          venta: body.venta,
          inventario: body.inventario,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,
};

export const unidadesController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarUnidadesQuery;
    res.status(200).json(await unidadesService.listar(q.soloActivas));
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as UnidadIdParams;
    res.status(200).json(await unidadesService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearUnidadBody;

    const creada = await unidadesService.crear(
      actorDe(req),
      {
        codigo: body.codigo,
        descripcion: body.descripcion,
        simbolo: body.simbolo,
        orden: body.orden,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).location(`/api/v1/unidades/${creada.idUnidad}`).json(creada);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as UnidadIdParams;
    const body = req.body as ActualizarUnidadBody;

    res.status(200).json(
      await unidadesService.actualizar(
        actorDe(req),
        id,
        {
          codigo: body.codigo,
          descripcion: body.descripcion,
          simbolo: body.simbolo,
          orden: body.orden,
          activo: body.activo,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,

  eliminar: (async (req, res: Response) => {
    const { id } = req.params as unknown as UnidadIdParams;

    await unidadesService.eliminar(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });

    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
