/**
 * Esquemas de entrada del modulo tickets.
 *
 * `.strict()` rechaza campos no declarados: evita que un cliente mande
 * `{ idAgente: "..." }` en un alta y que ese campo llegue por accidente a la
 * capa de datos (mass assignment, A.8.28).
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

export const listarTicketsQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    /* Techo de 100: evita que una peticion pida 10 millones de filas
       (A.8.6, gestion de capacidad). */
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    estado: z
      .enum(['nuevo', 'asignado', 'en_progreso', 'en_espera', 'resuelto', 'cerrado', 'cancelado'])
      .optional(),
    idCliente: uuidSchema.optional(),
  })
  .strict();

export const ticketIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const crearTicketBody = z
  .object({
    titulo: z.string().trim().min(3).max(150),
    descripcion: z.string().trim().min(1).max(10_000),
    prioridad: z.enum(['baja', 'media', 'alta', 'critica']).default('media'),
    /* Solo lo usan los agentes internos; el servicio lo ignora o lo rechaza
       para un usuario de cliente. */
    idCliente: uuidSchema.optional(),
  })
  .strict();

export type ListarTicketsQuery = z.infer<typeof listarTicketsQuery>;
export type TicketIdParams = z.infer<typeof ticketIdParams>;
export type CrearTicketBody = z.infer<typeof crearTicketBody>;
