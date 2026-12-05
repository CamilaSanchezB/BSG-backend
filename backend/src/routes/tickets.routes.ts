/**
 * Rutas del modulo tickets.
 *
 * La ruta solo declara: metodo, path y la cadena de middlewares. Leyendo este
 * archivo se sabe exactamente que controles atraviesa cada endpoint, que es
 * justo lo que un auditor va a querer revisar (ISO 27001 A.5.15).
 *
 * Orden de la cadena, siempre el mismo:
 *   authenticate -> authorize -> validate -> controller
 *
 * `tickets:escritura` habilita las tres mutaciones y el comentario. La
 * distincion mas fina (un usuario de cliente puede comentar pero no cambiar
 * prioridad ni reasignar) la hace el servicio sobre los datos del ticket, no
 * un permiso aparte: el panel la deduce de `transicionesPosibles` y
 * `puedeGestionar` que vienen en el detalle.
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { ticketsController } from '../controllers/tickets.controller.js';
import {
  actualizarTicketBody,
  crearDetalleBody,
  crearTicketBody,
  listarDetallesQuery,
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

ticketsRouter.post(
  '/',
  authorize('tickets', 'escritura'),
  validate({ body: crearTicketBody }),
  ticketsController.crear,
);

ticketsRouter.get(
  '/:id',
  authorize('tickets', 'lectura'),
  validate({ params: ticketIdParams }),
  ticketsController.obtener,
);

ticketsRouter.patch(
  '/:id',
  authorize('tickets', 'escritura'),
  validate({ params: ticketIdParams, body: actualizarTicketBody }),
  ticketsController.actualizar,
);

// --- Hilo (detalle_tickets) ------------------------------------------------

ticketsRouter.get(
  '/:id/detalles',
  authorize('tickets', 'lectura'),
  validate({ params: ticketIdParams, query: listarDetallesQuery }),
  ticketsController.listarDetalles,
);

ticketsRouter.post(
  '/:id/detalles',
  authorize('tickets', 'escritura'),
  validate({ params: ticketIdParams, body: crearDetalleBody }),
  ticketsController.crearDetalle,
);
