/**
 * Esquemas de entrada del modulo tickets.
 *
 * `.strict()` rechaza campos no declarados: evita que un cliente mande
 * `{ idAgente: "..." }` en un alta y que ese campo llegue por accidente a la
 * capa de datos (mass assignment, A.8.28).
 */
import { z } from 'zod';

import { idArchivosSchema } from './archivos.schema.js';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

export const codigoEstado = z.enum([
  'nuevo',
  'asignado',
  'en_progreso',
  'en_espera',
  'resuelto',
  'cerrado',
  'cancelado',
]);

export const prioridadSchema = z.enum(['baja', 'media', 'alta', 'critica']);

export const tipoIncidenciaSchema = z.enum(['software', 'hardware']);

export const listarTicketsQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    /* Techo de 100: evita que una peticion pida 10 millones de filas
       (A.8.6, gestion de capacidad). */
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    busqueda: z.string().trim().min(1).max(100).optional(),
    estado: codigoEstado.optional(),
    prioridad: prioridadSchema.optional(),
    idCliente: uuidSchema.optional(),
    idAgente: z.union([uuidSchema, z.literal('sin_asignar')]).optional(),
    idArea: uuidSchema.optional(),
    tipoIncidencia: tipoIncidenciaSchema.optional(),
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
    prioridad: prioridadSchema.default('media'),
    /* Solo lo usan los agentes internos; el servicio lo ignora o lo rechaza
       para un usuario de cliente. */
    idCliente: uuidSchema.optional(),
    /* Dueno del ticket (fila de usuarios_clientes del partner). Si lo carga
       un agente puede elegirlo a mano o dejarlo null; si lo carga un cliente
       se fuerza su propio vinculo. */
    idUsuarioCliente: uuidSchema.nullable().optional(),
    /* Diferencia entre incidencia de software o hardware. Si es hardware y el
       dueno tiene un activo imputado, impacta automaticamente en ese activo. */
    tipoIncidencia: tipoIncidenciaSchema.nullable().optional(),
    /* Area opcional del ticket. Si un usuario de cliente omite la clave, el
       servicio toma su area predeterminada (si tiene); si manda null, queda
       sin area; si manda otro UUID, usa esa area. */
    idArea: uuidSchema.nullable().optional(),
    /* Archivos ya subidos a /archivos, que se vinculan a este ticket. */
    idArchivos: idArchivosSchema,
  })
  .strict();

/**
 * Actualizacion parcial del ticket.
 *
 * Semantica deliberada de cada campo:
 *   - omitir una clave        = no tocar ese campo
 *   - `"idAgente": null`      = desasignar (distinto de omitirla)
 *   - `fechaActualizacion`    = testigo de concurrencia optimista; si viene y
 *                               no coincide con el valor guardado, 409.
 *
 * Se exige al menos un campo de cambio: un PATCH vacio seria una escritura
 * que no escribe nada y dispararia el trigger de fecha_actualizacion,
 * invalidando el testigo de otro cliente sin motivo.
 */
export const actualizarTicketBody = z
  .object({
    estado: codigoEstado.optional(),
    prioridad: prioridadSchema.optional(),
    idAgente: uuidSchema.nullable().optional(),
    idArea: uuidSchema.nullable().optional(),
    idUsuarioCliente: uuidSchema.nullable().optional(),
    tipoIncidencia: tipoIncidenciaSchema.nullable().optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.estado !== undefined ||
      d.prioridad !== undefined ||
      d.idAgente !== undefined ||
      d.idArea !== undefined ||
      d.idUsuarioCliente !== undefined ||
      d.tipoIncidencia !== undefined,
    {
      message:
        'hay que enviar al menos uno de: estado, prioridad, idAgente, idArea, idUsuarioCliente, tipoIncidencia',
    },
  );

export const listarDetallesQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(50),
  })
  .strict();

export const crearDetalleBody = z
  .object({
    cuerpo: z.string().trim().min(1).max(10_000),
    /**
     * true = nota interna, invisible para el usuario de cliente.
     * Solo los agentes pueden ponerlo en true; para un usuario de cliente el
     * servicio lo fuerza a false.
     */
    esInterno: z.boolean().default(false),
    tipo: z.enum(['mensaje', 'comentario', 'resolucion']).default('mensaje'),
    /** Detalle del mismo ticket al que responde. */
    idCitado: uuidSchema.optional(),
    /* Archivos ya subidos a /archivos, que cuelgan de esta entrada. Heredan
       su visibilidad: el adjunto de una nota interna no se le muestra al
       usuario de cliente. */
    idArchivos: idArchivosSchema,
  })
  .strict();

export type ListarTicketsQuery = z.infer<typeof listarTicketsQuery>;
export type TicketIdParams = z.infer<typeof ticketIdParams>;
export type CrearTicketBody = z.infer<typeof crearTicketBody>;
export type ActualizarTicketBody = z.infer<typeof actualizarTicketBody>;
export type ListarDetallesQuery = z.infer<typeof listarDetallesQuery>;
export type CrearDetalleBody = z.infer<typeof crearDetalleBody>;
