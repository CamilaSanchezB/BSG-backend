import { z } from 'zod';

const uuidSchema = z.string().uuid('debe ser un UUID valido');

export const CLASIFICACIONES_PARTNER = ['cliente', 'proveedor'] as const;

export const CONDICIONES_IVA = [
  'responsable inscripto',
  'monotributista',
  'consumidor final',
  'exento',
] as const;

const textoOpcionalNulo = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

export const listarPartnersQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(50),
    /** Texto libre sobre razon social y codigo. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    clasificacion: z.enum(CLASIFICACIONES_PARTNER).default('cliente'),
    /** Por defecto solo activos (compatibilidad con selectores). */
    activo: z.enum(['true', 'false', 'todos']).default('true'),
    idTipoPartner: uuidSchema.optional(),
  })
  .strict();

export const partnerIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

const cuitSchema = z
  .string()
  .trim()
  .transform((v) => v.replaceAll('-', ''))
  .refine((v) => v === '' || /^[0-9]{11}$/.test(v), 'debe tener 11 digitos numericos')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const mailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (v) => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v),
    'debe ser un correo electronico valido',
  )
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const crearPartnerBody = z
  .object({
    codigo: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,8}$/, 'debe tener entre 2 y 8 caracteres (letras, digitos, _ o -)'),
    razonSocial: z.string().trim().min(2, 'debe tener al menos 2 caracteres').max(200),
    clasificacion: z.enum(CLASIFICACIONES_PARTNER).default('cliente'),
    idTipoPartner: uuidSchema,
    idListaPrecio: uuidSchema,
    cuit: cuitSchema,
    telefono: textoOpcionalNulo(20),
    mail: mailSchema,
    condicionIva: z.enum(CONDICIONES_IVA).nullable().optional(),
    origen: textoOpcionalNulo(45),
    potencial: z.boolean().default(false),
    detalle: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export const actualizarPartnerBody = z
  .object({
    razonSocial: z.string().trim().min(2).max(200).optional(),
    idTipoPartner: uuidSchema.optional(),
    idListaPrecio: uuidSchema.optional(),
    cuit: cuitSchema,
    telefono: textoOpcionalNulo(20),
    mail: mailSchema,
    condicionIva: z.enum(CONDICIONES_IVA).nullable().optional(),
    origen: textoOpcionalNulo(45),
    idUsuarioContacto: uuidSchema.nullable().optional(),
    potencial: z.boolean().optional(),
    activo: z.boolean().optional(),
    detalle: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.razonSocial !== undefined ||
      d.idTipoPartner !== undefined ||
      d.idListaPrecio !== undefined ||
      d.cuit !== undefined ||
      d.telefono !== undefined ||
      d.mail !== undefined ||
      d.condicionIva !== undefined ||
      d.origen !== undefined ||
      d.idUsuarioContacto !== undefined ||
      d.potencial !== undefined ||
      d.activo !== undefined ||
      d.detalle !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export type ListarPartnersQuery = z.infer<typeof listarPartnersQuery>;
export type PartnerIdParams = z.infer<typeof partnerIdParams>;
export type CrearPartnerBody = z.infer<typeof crearPartnerBody>;
export type ActualizarPartnerBody = z.infer<typeof actualizarPartnerBody>;
