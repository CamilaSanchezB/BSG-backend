/** Controlador de la configuracion de comprobantes. */
import type { Request, RequestHandler, Response } from 'express';

import { configuracionComprobantesService } from '../services/configuracion-comprobantes.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type {
  ActualizarSerieBody,
  ActualizarTipoBody,
  SerieIdParams,
  TipoParams,
} from '../schemas/configuracion-comprobantes.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const configuracionComprobantesController = {
  listarTipos: (async (_req, res: Response) => {
    res.status(200).json(await configuracionComprobantesService.listarTipos());
  }) satisfies RequestHandler as RequestHandler,

  actualizarTipo: (async (req, res: Response) => {
    const { tipo } = req.params as unknown as TipoParams;
    const body = req.body as ActualizarTipoBody;

    res.status(200).json(
      await configuracionComprobantesService.actualizarTipo(
        actorDe(req),
        tipo,
        {
          descripcion: body.descripcion,
          activo: body.activo,
          letraPorOmision: body.letraPorOmision,
          letraFija: body.letraFija,
          puntoVentaPorOmision: body.puntoVentaPorOmision,
          porcentajeIvaPorOmision: body.porcentajeIvaPorOmision,
          plazoVencimientoDias: body.plazoVencimientoDias,
          loNumeraElSistema: body.loNumeraElSistema,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,

  listarSeries: (async (_req, res: Response) => {
    res.status(200).json(await configuracionComprobantesService.listarSeries());
  }) satisfies RequestHandler as RequestHandler,

  actualizarSerie: (async (req, res: Response) => {
    const { id } = req.params as unknown as SerieIdParams;
    const body = req.body as ActualizarSerieBody;

    res.status(200).json(
      await configuracionComprobantesService.actualizarSerie(
        actorDe(req),
        id,
        {
          proximoNumero: body.proximoNumero,
          activa: body.activa,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,
};
