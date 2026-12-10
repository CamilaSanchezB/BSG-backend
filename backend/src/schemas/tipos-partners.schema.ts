/**
 * Esquemas de entrada del ABM de tipos de partners y sus campos dinamicos.
 */
import { z } from 'zod';

const uuidSchema = z.string().uuid('debe ser un UUID valido');

export const TIPOS_CAMPO_DINAMICO = [
  'texto',
  'numero',
  'fecha',
  'booleano',
  'seleccion',
  'frecuencia',
  'servicios',
] as const;

export type TipoCampoDinamico = (typeof TIPOS_CAMPO_DINAMICO)[number];

export const FRECUENCIAS_FACTURACION = [
  'semanal',
  'quincenal',
  'mensual',
  'bimestral',
  'trimestral',
  'semestral',
  'anual',
] as const;

export type FrecuenciaFacturacion = (typeof FRECUENCIAS_FACTURACION)[number];

export const definicionCampoSchema = z
  .object({
    clave: z
      .string()
      .trim()
      .regex(
        /^[a-z][a-z0-9_]{1,39}$/,
        'debe empezar con minuscula y usar solo minusculas, digitos y _ (2 a 40 caracteres)',
      ),
    etiqueta: z.string().trim().min(1, 'debe tener etiqueta').max(80),
    tipo: z.enum(TIPOS_CAMPO_DINAMICO),
    requerido: z.boolean().default(false),
    opciones: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  })
  .strict()
  .refine(
    (c) => c.tipo !== 'seleccion' || (c.opciones !== undefined && c.opciones.length > 0),
    {
      message: 'un campo de tipo seleccion debe definir al menos una opcion',
      path: ['opciones'],
    },
  );

export type DefinicionCampo = z.infer<typeof definicionCampoSchema>;

const esquemaCamposSchema = z
  .array(definicionCampoSchema)
  .max(40, 'no puede superar los 40 campos dinamicos')
  .refine(
    (campos) => {
      const claves = new Set(campos.map((c) => c.clave));
      return claves.size === campos.length;
    },
    { message: 'no puede haber dos campos con la misma clave' },
  );

export const listarTiposPartnersQuery = z
  .object({
    soloActivos: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  })
  .strict();

export const tipoPartnerIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const crearTipoPartnerBody = z
  .object({
    codigo: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z][a-z0-9_]{1,19}$/,
        'debe empezar con minuscula y usar solo minusculas, digitos y _ (2 a 20 caracteres)',
      ),
    descripcion: z.string().trim().min(2, 'debe tener al menos 2 caracteres').max(60),
    activo: z.boolean().default(true),
    generaFacturaRecurrente: z.boolean().default(false),
    esquemaCampos: esquemaCamposSchema.default([]),
  })
  .strict();

export const actualizarTipoPartnerBody = z
  .object({
    codigo: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z][a-z0-9_]{1,19}$/,
        'debe empezar con minuscula y usar solo minusculas, digitos y _ (2 a 20 caracteres)',
      )
      .optional(),
    descripcion: z.string().trim().min(2).max(60).optional(),
    activo: z.boolean().optional(),
    generaFacturaRecurrente: z.boolean().optional(),
    esquemaCampos: esquemaCamposSchema.optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.codigo !== undefined ||
      d.descripcion !== undefined ||
      d.activo !== undefined ||
      d.generaFacturaRecurrente !== undefined ||
      d.esquemaCampos !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export type ListarTiposPartnersQuery = z.infer<typeof listarTiposPartnersQuery>;
export type TipoPartnerIdParams = z.infer<typeof tipoPartnerIdParams>;
export type CrearTipoPartnerBody = z.infer<typeof crearTipoPartnerBody>;
export type ActualizarTipoPartnerBody = z.infer<typeof actualizarTipoPartnerBody>;
