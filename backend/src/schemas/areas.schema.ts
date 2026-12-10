/**
 * Esquemas de entrada del catalogo de areas.
 */
import { z } from 'zod';

const uuidSchema = z.string().uuid('debe ser un UUID valido');

const booleanoDeQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const listarAreasQuery = z
  .object({
    /** true devuelve solo las activas; por defecto vienen todas. */
    soloActivas: booleanoDeQuery.default('false'),
  })
  .strict();

export const areaIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const crearAreaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80),
    descripcion: z
      .string()
      .trim()
      .max(200)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    orden: z.coerce.number().int().min(0).max(32_000).default(0),
  })
  .strict();

export const actualizarAreaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80).optional(),
    descripcion: z
      .string()
      .trim()
      .max(200)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    orden: z.coerce.number().int().min(0).max(32_000).optional(),
    activo: z.boolean().optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.nombre !== undefined ||
      d.descripcion !== undefined ||
      d.orden !== undefined ||
      d.activo !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export type ListarAreasQuery = z.infer<typeof listarAreasQuery>;
export type AreaIdParams = z.infer<typeof areaIdParams>;
export type CrearAreaBody = z.infer<typeof crearAreaBody>;
export type ActualizarAreaBody = z.infer<typeof actualizarAreaBody>;
