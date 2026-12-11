/**
 * Controlador de tickets.
 *
 * Responsabilidad unica: traducir HTTP <-> dominio.
 *   - lee lo ya validado de req
 *   - llama al servicio
 *   - elige el codigo de estado
 *
 * No valida (eso es del middleware `validate`), no decide permisos (eso es de
 * `authorize` y del servicio) y no escribe SQL (eso es del repositorio).
 * Mantener esta frontera es lo que hace que el servicio se pueda testear sin
 * levantar un servidor.
 */
import type { Request, RequestHandler, Response } from 'express';

import { ticketsService } from '../services/tickets.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarTicketBody,
  CrearDetalleBody,
  CrearTicketBody,
  ListarDetallesQuery,
  ListarTicketsQuery,
  TicketIdParams,
} from '../schemas/tickets.schema.js';

/** El usuario siempre existe aqui porque `authenticate` corre antes. */
function usuarioDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const ticketsController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarTicketsQuery;

    const resultado = await ticketsService.listar(usuarioDe(req), {
      pagina: q.pagina,
      porPagina: q.porPagina,
      busqueda: q.busqueda,
      estado: q.estado,
      prioridad: q.prioridad,
      idCliente: q.idCliente,
      idAgente: q.idAgente,
      idArea: q.idArea,
      tipoIncidencia: q.tipoIncidencia,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as TicketIdParams;

    const ticket = await ticketsService.obtener(usuarioDe(req), id);

    res.status(200).json(ticket);
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearTicketBody;

    const creado = await ticketsService.crear(
      usuarioDe(req),
      {
        titulo: body.titulo,
        descripcion: body.descripcion,
        prioridad: body.prioridad,
        idCliente: body.idCliente,
        idUsuarioCliente: body.idUsuarioCliente,
        tipoIncidencia: body.tipoIncidencia,
        idArea: body.idArea,
        idArchivos: body.idArchivos,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    /* 201 + Location: el cliente sabe donde quedo el recurso nuevo. */
    res.status(201).location(`/api/v1/tickets/${creado.idTicket}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as TicketIdParams;
    const body = req.body as ActualizarTicketBody;

    /* Se devuelve el detalle completo y no 204: asi el panel pinta el estado
       nuevo sin un GET intermedio donde mostraria datos viejos. */
    const ticket = await ticketsService.actualizar(
      usuarioDe(req),
      id,
      {
        estado: body.estado,
        prioridad: body.prioridad,
        idAgente: body.idAgente,
        idArea: body.idArea,
        idUsuarioCliente: body.idUsuarioCliente,
        tipoIncidencia: body.tipoIncidencia,
        fechaActualizacion: body.fechaActualizacion,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(ticket);
  }) satisfies RequestHandler as RequestHandler,

  listarDetalles: (async (req, res: Response) => {
    const { id } = req.params as unknown as TicketIdParams;
    const q = req.query as unknown as ListarDetallesQuery;

    const resultado = await ticketsService.listarDetalles(usuarioDe(req), id, {
      pagina: q.pagina,
      porPagina: q.porPagina,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  crearDetalle: (async (req, res: Response) => {
    const { id } = req.params as unknown as TicketIdParams;
    const body = req.body as CrearDetalleBody;

    const creado = await ticketsService.crearDetalle(
      usuarioDe(req),
      id,
      {
        cuerpo: body.cuerpo,
        esInterno: body.esInterno,
        tipo: body.tipo,
        idCitado: body.idCitado,
        idArchivos: body.idArchivos,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).json(creado);
  }) satisfies RequestHandler as RequestHandler,
};
