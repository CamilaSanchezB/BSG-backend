/**
 * Esquemas de entrada del modulo de cuentas, cajas e imputacion de gastos.
 */
import { z } from 'zod';

const uuidSchema = z.string().uuid('debe ser un UUID valido');
const fechaSolaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'debe tener formato AAAA-MM-DD');

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const booleanoDeQuery = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

export const TIPOS_MOVIMIENTO = [
  'ingreso',
  'egreso',
  'retiro',
  'compra_usd',
  'extraccion',
  'deposito',
] as const;

export const ESTADOS_MOVIMIENTO = ['real', 'previsto'] as const;
export const TIPOS_CUENTA = ['operativa', 'personal_dueno', 'proyecto', 'otra'] as const;
export const AMBITOS_CATEGORIA = ['ingreso', 'egreso', 'personal'] as const;

export const idParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const resumenQuery = z
  .object({
    mesInicio: fechaSolaSchema.optional(),
  })
  .strict();

export const actualizarConfiguracionFinancieraBody = z
  .object({
    mesInicio: fechaSolaSchema.optional(),
    tipoCambioUsd: z.coerce.number().positive().max(100_000_000).optional(),
    topeMonotributoAnual: z.coerce.number().min(0).max(999_999_999_999).optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.mesInicio !== undefined ||
      d.tipoCambioUsd !== undefined ||
      d.topeMonotributoAnual !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export const actualizarCajaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80).optional(),
    descripcion: textoOpcional(200),
    saldoInicial: z.coerce.number().min(-999_999_999_999).max(999_999_999_999).optional(),
    activa: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.nombre !== undefined ||
      d.descripcion !== undefined ||
      d.saldoInicial !== undefined ||
      d.activa !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export const listarCatalogoQuery = z
  .object({
    soloActivas: booleanoDeQuery.default('false'),
  })
  .strict();

export const crearCuentaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80),
    tipo: z.enum(TIPOS_CUENTA).default('operativa'),
    esPersonal: z.boolean().default(false),
    descripcion: textoOpcional(200),
    orden: z.coerce.number().int().min(0).max(32_000).default(50),
  })
  .strict();

export const actualizarCuentaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80).optional(),
    tipo: z.enum(TIPOS_CUENTA).optional(),
    esPersonal: z.boolean().optional(),
    descripcion: textoOpcional(200),
    activa: z.boolean().optional(),
    orden: z.coerce.number().int().min(0).max(32_000).optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.nombre !== undefined ||
      d.tipo !== undefined ||
      d.esPersonal !== undefined ||
      d.descripcion !== undefined ||
      d.activa !== undefined ||
      d.orden !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export const listarCategoriasQuery = z
  .object({
    ambito: z.enum(AMBITOS_CATEGORIA).optional(),
    soloActivas: booleanoDeQuery.default('false'),
  })
  .strict();

export const crearCategoriaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80),
    ambito: z.enum(AMBITOS_CATEGORIA),
    orden: z.coerce.number().int().min(0).max(32_000).default(50),
  })
  .strict();

export const actualizarCategoriaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80).optional(),
    activa: z.boolean().optional(),
    orden: z.coerce.number().int().min(0).max(32_000).optional(),
  })
  .strict()
  .refine(
    (d) => d.nombre !== undefined || d.activa !== undefined || d.orden !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export const listarMovimientosQuery = z
  .object({
    q: z.string().trim().max(120).optional(),
    tipo: z.enum(TIPOS_MOVIMIENTO).optional(),
    estado: z.enum(ESTADOS_MOVIMIENTO).optional(),
    idCuenta: uuidSchema.optional(),
    idCaja: uuidSchema.optional(),
    idCategoria: uuidSchema.optional(),
    idComprobante: uuidSchema.optional(),
    idPartner: uuidSchema.optional(),
    soloPersonales: booleanoDeQuery.optional(),
    desde: fechaSolaSchema.optional(),
    hasta: fechaSolaSchema.optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    porPagina: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

export const crearMovimientoBody = z
  .object({
    fecha: fechaSolaSchema,
    tipo: z.enum(TIPOS_MOVIMIENTO),
    estado: z.enum(ESTADOS_MOVIMIENTO).default('real'),
    idCuenta: uuidSchema.nullable().optional(),
    idCaja: uuidSchema,
    idCajaDestino: uuidSchema.nullable().optional(),
    idCategoria: uuidSchema.nullable().optional(),
    idComprobante: uuidSchema.nullable().optional(),
    idPartner: uuidSchema.nullable().optional(),
    contraparteLibre: textoOpcional(120),
    descripcion: z.string().trim().min(1).max(300),
    medioPago: textoOpcional(40),
    montoArs: z.coerce.number().positive().max(999_999_999_999).optional(),
    montoUsd: z.coerce.number().positive().max(999_999_999_999).nullable().optional(),
    tcAplicado: z.coerce.number().positive().max(100_000_000).nullable().optional(),
    facturado: z.boolean().optional(),
    numeroComprobanteExterno: textoOpcional(60),
  })
  .strict();

export const actualizarMovimientoBody = z
  .object({
    fecha: fechaSolaSchema.optional(),
    tipo: z.enum(TIPOS_MOVIMIENTO).optional(),
    estado: z.enum(ESTADOS_MOVIMIENTO).optional(),
    idCuenta: uuidSchema.nullable().optional(),
    idCaja: uuidSchema.optional(),
    idCajaDestino: uuidSchema.nullable().optional(),
    idCategoria: uuidSchema.nullable().optional(),
    idComprobante: uuidSchema.nullable().optional(),
    idPartner: uuidSchema.nullable().optional(),
    contraparteLibre: textoOpcional(120),
    descripcion: z.string().trim().min(1).max(300).optional(),
    medioPago: textoOpcional(40),
    montoArs: z.coerce.number().positive().max(999_999_999_999).optional(),
    montoUsd: z.coerce.number().positive().max(999_999_999_999).nullable().optional(),
    tcAplicado: z.coerce.number().positive().max(100_000_000).nullable().optional(),
    facturado: z.boolean().optional(),
    numeroComprobanteExterno: textoOpcional(60),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'hay que enviar al menos un campo a modificar',
  });

export const listarComprobantesImputablesQuery = z
  .object({
    q: z.string().trim().max(120).optional(),
    soloPendientes: booleanoDeQuery.default('false'),
    porPagina: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict();

export const listarTiposCambioQuery = z
  .object({
    desde: fechaSolaSchema.optional(),
    hasta: fechaSolaSchema.optional(),
  })
  .strict();

export const fechaTipoCambioParams = z
  .object({
    fecha: fechaSolaSchema,
  })
  .strict();

export const guardarTipoCambioBody = z
  .object({
    valor: z.coerce.number().positive().max(100_000_000),
    observaciones: textoOpcional(200),
    actualizarReferencia: z.boolean().default(false),
  })
  .strict();

export type IdParams = z.infer<typeof idParams>;
export type ResumenQuery = z.infer<typeof resumenQuery>;
export type ActualizarConfiguracionFinancieraBody = z.infer<
  typeof actualizarConfiguracionFinancieraBody
>;
export type ActualizarCajaBody = z.infer<typeof actualizarCajaBody>;
export type ListarCatalogoQuery = z.infer<typeof listarCatalogoQuery>;
export type CrearCuentaBody = z.infer<typeof crearCuentaBody>;
export type ActualizarCuentaBody = z.infer<typeof actualizarCuentaBody>;
export type ListarCategoriasQuery = z.infer<typeof listarCategoriasQuery>;
export type CrearCategoriaBody = z.infer<typeof crearCategoriaBody>;
export type ActualizarCategoriaBody = z.infer<typeof actualizarCategoriaBody>;
export type ListarMovimientosQuery = z.infer<typeof listarMovimientosQuery>;
export type CrearMovimientoBody = z.infer<typeof crearMovimientoBody>;
export type ActualizarMovimientoBody = z.infer<typeof actualizarMovimientoBody>;
export type ListarComprobantesImputablesQuery = z.infer<
  typeof listarComprobantesImputablesQuery
>;
export type ListarTiposCambioQuery = z.infer<typeof listarTiposCambioQuery>;
export type FechaTipoCambioParams = z.infer<typeof fechaTipoCambioParams>;
export type GuardarTipoCambioBody = z.infer<typeof guardarTipoCambioBody>;
