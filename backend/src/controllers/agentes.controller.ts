/** Controlador de agentes. */
import type { RequestHandler, Response } from 'express';

import { agentesService } from '../services/agentes.service.js';
import type { ListarAgentesQuery } from '../schemas/agentes.schema.js';

export const agentesController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarAgentesQuery;

    const resultado = await agentesService.listar({
      pagina: q.pagina,
      porPagina: q.porPagina,
      busqueda: q.busqueda,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,
};
