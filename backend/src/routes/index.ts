/**
 * Montaje de rutas de la API.
 *
 * El prefijo de version (/api/v1) permite romper el contrato en v2 sin dejar
 * sin servicio a los clientes viejos.
 */
import { Router } from 'express';

import { authRouter } from './auth.routes.js';
import { ticketsRouter } from './tickets.routes.js';
import { areasRouter } from './areas.routes.js';
import { partnersRouter } from './partners.routes.js';
import { tiposPartnersRouter } from './tipos-partners.routes.js';
import { agentesRouter } from './agentes.routes.js';
import { usuariosRouter } from './usuarios.routes.js';
import { rolesRouter } from './roles.routes.js';
import { archivosRouter } from './archivos.routes.js';
import { productosRouter, unidadesRouter } from './productos.routes.js';
import { listasPreciosRouter } from './listas-precios.routes.js';
import { comprobantesRouter } from './comprobantes.routes.js';
import { configuracionRouter } from './configuracion.routes.js';
import { cuentasRouter } from './cuentas.routes.js';
import { activosRouter } from './activos.routes.js';
import { dbSaludable } from '../config/db.js';

export const apiRouter = Router();

/**
 * Health check.
 *
 * Deliberadamente escueto: no revela version, dependencias ni topologia. Un
 * endpoint de health verboso le regala al atacante el inventario del sistema
 * (A.8.28). El detalle para monitoreo va por un canal interno autenticado.
 */
apiRouter.get('/health', async (_req, res) => {
  const bd = await dbSaludable();
  res.status(bd ? 200 : 503).json({ estado: bd ? 'ok' : 'degradado' });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/tickets', ticketsRouter);
apiRouter.use('/areas', areasRouter);
apiRouter.use('/partners', partnersRouter);
apiRouter.use('/tipos-partners', tiposPartnersRouter);
apiRouter.use('/agentes', agentesRouter);
apiRouter.use('/usuarios', usuariosRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/archivos', archivosRouter);
apiRouter.use('/productos', productosRouter);
apiRouter.use('/unidades', unidadesRouter);
apiRouter.use('/listas-precios', listasPreciosRouter);
apiRouter.use('/comprobantes', comprobantesRouter);
apiRouter.use('/configuracion', configuracionRouter);
apiRouter.use('/cuentas', cuentasRouter);
apiRouter.use('/activos', activosRouter);

/* Cada modulo repite la misma estructura: routes -> controller -> service ->
   repository, con authenticate + authorize('<modulo>', '<accion>').  */
