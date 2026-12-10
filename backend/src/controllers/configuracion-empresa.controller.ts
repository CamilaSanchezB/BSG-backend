/** Controlador de datos fiscales de la empresa emisora. */
import type { Request, RequestHandler, Response } from 'express';

import { configuracionEmpresaService } from '../services/configuracion-empresa.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type { ActualizarDatosEmpresaBody } from '../schemas/configuracion-empresa.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const configuracionEmpresaController = {
  obtener: (async (_req, res: Response) => {
    res.status(200).json(await configuracionEmpresaService.obtener());
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const body = req.body as ActualizarDatosEmpresaBody;
    res.status(200).json(
      await configuracionEmpresaService.actualizar(
        actorDe(req),
        {
          razonSocial: body.razonSocial,
          cuit: body.cuit,
          domicilioComercial: body.domicilioComercial,
          condicionIva: body.condicionIva,
          ingresosBrutos: body.ingresosBrutos,
          fechaInicioActividades: body.fechaInicioActividades,
          fechaActualizacion: body.fechaActualizacion,
        },
        { ip: req.ip, requestId: req.requestId },
      ),
    );
  }) satisfies RequestHandler as RequestHandler,
};
