/**
 * Rutas del modulo tickets.
 *
 * La ruta solo declara: metodo, path y la cadena de middlewares. Leyendo este
 * archivo se sabe exactamente que controles atraviesa cada endpoint, que es
 * justo lo que un auditor va a querer revisar (ISO 27001 A.5.15).
 *
 * Orden de la cadena, siempre el mismo:
 *   authenticate -> authorize -> validate -> controller
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { ticketsController } from '../controllers/tickets.controller.js';
import {
  crearTicketBody,
  listarTicketsQuery,
  ticketIdParams,
} from '../schemas/tickets.schema.js';

export const ticketsRouter = Router();

/* Autenticacion obligatoria para todo el modulo: se aplica una sola vez en
   lugar de repetirla por ruta, asi no se puede olvidar en un endpoint nuevo. */
ticketsRouter.use(authenticate);

ticketsRouter.get(
  '/',
  authorize('tickets', 'lectura'),
  validate({ query: listarTicketsQuery }),
  ticketsController.listar,
);

ticketsRouter.get(
  '/:id',
  authorize('tickets', 'lectura'),
  validate({ params: ticketIdParams }),
  ticketsController.obtener,
);

ticketsRouter.post(
  '/',
  authorize('tickets', 'escritura'),
  validate({ body: crearTicketBody }),
  ticketsController.crear,
);
