/**
 * Esquemas Zod para el modulo de control de activos.
 */
import { z } from 'zod';

export const ESTADOS_ACTIVO = [
  'disponible',
  'asignado',
  'en_mantenimiento',
  'en_reparacion',
  'dado_de_baja',
  'extraviado',
] as const;

export const CONDICIONES_ACTIVO = ['excelente', 'bueno', 'regular', 'malo'] as const;

export const MODOS_QR = ['solo_qr', 'con_texto', 'con_texto_y_logo'] as const;

export const TIPOS_MANTENIMIENTO = [
  'preventivo',
  'correctivo',
  'reparacion',
  'calibracion',
  'inspeccion',
] as const;

export const ESTADOS_MANTENIMIENTO = [
  'programado',
  'en_curso',
  'completado',
  'cancelado',
] as const;

export const PRIORIDADES_MANTENIMIENTO = ['baja', 'media', 'alta', 'critica'] as const;

export const TIPOS_IMPUTACION = [
  'asignacion',
  'devolucion',
  'transferencia',
  'inspeccion',
  'baja',
] as const;

export const MONEDAS_ACTIVO = ['ARS', 'USD'] as const;

const uuidSchema = z.string().uuid('Debe ser un UUID valido');
const fechaIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Debe tener formato YYYY-MM-DD');

const booleanoQuery = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

const enteroPositivoQuery = (defecto: number, maximo: number) =>
  z.coerce.number().int().min(1).max(maximo).default(defecto);

export const activoIdParams = z.object({ id: uuidSchema }).strict();
export const partnerIdParams = z.object({ idPartner: uuidSchema }).strict();

// ---------------------------------------------------------------------
// Catalogos: categorias y ubicaciones
// ---------------------------------------------------------------------
export const listarCatalogoQuery = z
  .object({
    soloActivas: booleanoQuery,
  })
  .strict();

export const crearCategoriaBody = z
  .object({
    nombre: z.string().trim().min(2).max(80),
    prefijo: z
      .string()
      .trim()
      .min(1)
      .max(12)
      .regex(/^[A-Za-z0-9-]+$/, 'Solo letras, numeros y guion')
      .transform((v) => v.toUpperCase())
      .default('ACT'),
    descripcion: z.string().trim().max(250).nullable().optional(),
    color: z.enum(['primario', 'info', 'exito', 'aviso', 'neutro']).default('primario'),
    orden: z.number().int().min(0).max(9999).default(0),
  })
  .strict();

export const actualizarCategoriaBody = crearCategoriaBody
  .partial()
  .extend({
    activa: z.boolean().optional(),
  })
  .strict();

export const crearUbicacionBody = z
  .object({
    nombre: z.string().trim().min(2).max(100),
    codigo: z.string().trim().max(24).nullable().optional(),
    direccion: z.string().trim().max(200).nullable().optional(),
    idPartner: uuidSchema.nullable().optional(),
    descripcion: z.string().trim().max(250).nullable().optional(),
  })
  .strict();

export const actualizarUbicacionBody = crearUbicacionBody
  .partial()
  .extend({
    activa: z.boolean().optional(),
  })
  .strict();

// ---------------------------------------------------------------------
// Configuracion QR por partner (y default Basalto)
// ---------------------------------------------------------------------
export const guardarConfigQrBody = z
  .object({
    modoDefault: z.enum(MODOS_QR),
    textoSuperior: z.string().trim().max(80).nullable().optional(),
    textoInferior: z.string().trim().max(120).nullable().optional(),
    mostrarCodigo: z.boolean().default(true),
    mostrarNombre: z.boolean().default(true),
    idArchivoLogo: uuidSchema.nullable().optional(),
  })
  .strict();

// ---------------------------------------------------------------------
// Activos (ABM)
// ---------------------------------------------------------------------
export const listarActivosQuery = z
  .object({
    busqueda: z.string().trim().max(120).optional(),
    estado: z.enum(ESTADOS_ACTIVO).optional(),
    idCategoria: uuidSchema.optional(),
    idUbicacion: uuidSchema.optional(),
    idPartner: uuidSchema.optional(),
    idResponsable: uuidSchema.optional(),
    idCuenta: uuidSchema.optional(),
    soloActivos: booleanoQuery,
    pagina: enteroPositivoQuery(1, 1000),
    porPagina: enteroPositivoQuery(25, 100),
  })
  .strict();

export const siguienteCodigoQuery = z
  .object({
    idCategoria: uuidSchema.optional(),
  })
  .strict();

export const crearActivoBody = z
  .object({
    codigo: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9._-]+$/, 'Solo letras, numeros, guion, guion bajo o punto')
      .transform((v) => v.toUpperCase())
      .optional(),
    nombre: z.string().trim().min(2).max(160),
    descripcion: z.string().trim().max(4000).nullable().optional(),
    idCategoria: uuidSchema.nullable().optional(),
    estado: z.enum(ESTADOS_ACTIVO).default('disponible'),
    condicion: z.enum(CONDICIONES_ACTIVO).default('bueno'),
    marca: z.string().trim().max(80).nullable().optional(),
    modelo: z.string().trim().max(100).nullable().optional(),
    numeroSerie: z.string().trim().max(120).nullable().optional(),
    idUbicacion: uuidSchema.nullable().optional(),
    idPartner: uuidSchema.nullable().optional(),
    idResponsable: uuidSchema.nullable().optional(),
    responsableExterno: z.string().trim().max(120).nullable().optional(),
    idCuenta: uuidSchema.nullable().optional(),
    idProveedor: uuidSchema.nullable().optional(),
    fechaCompra: fechaIsoSchema.nullable().optional(),
    valorCompra: z.number().min(0).max(999_999_999_999).nullable().optional(),
    moneda: z.enum(MONEDAS_ACTIVO).default('ARS'),
    garantiaHasta: fechaIsoSchema.nullable().optional(),
    notas: z.string().trim().max(4000).nullable().optional(),
    idArchivoFoto: uuidSchema.nullable().optional(),
    idArchivos: z.array(uuidSchema).max(5).optional(),
    idArchivosCompra: z.array(uuidSchema).max(5).optional(),
    qrModo: z.enum(MODOS_QR).nullable().optional(),
    qrTextoSuperior: z.string().trim().max(80).nullable().optional(),
    qrTextoInferior: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export const actualizarActivoBody = crearActivoBody
  .partial()
  .extend({
    activo: z.boolean().optional(),
    eliminarFotoPrincipal: z.boolean().optional(),
    eliminarIdArchivos: z.array(uuidSchema).max(20).optional(),
  })
  .strict();

// ---------------------------------------------------------------------
// Mantenimientos y reparaciones
// ---------------------------------------------------------------------
export const listarMantenimientosQuery = z
  .object({
    idActivo: uuidSchema.optional(),
    estado: z.enum(ESTADOS_MANTENIMIENTO).optional(),
    tipo: z.enum(TIPOS_MANTENIMIENTO).optional(),
    prioridad: z.enum(PRIORIDADES_MANTENIMIENTO).optional(),
    busqueda: z.string().trim().max(120).optional(),
    soloVencidos: booleanoQuery,
    pagina: enteroPositivoQuery(1, 1000),
    porPagina: enteroPositivoQuery(25, 100),
  })
  .strict();

export const crearMantenimientoBody = z
  .object({
    idActivo: uuidSchema,
    tipo: z.enum(TIPOS_MANTENIMIENTO),
    estado: z.enum(ESTADOS_MANTENIMIENTO).default('programado'),
    prioridad: z.enum(PRIORIDADES_MANTENIMIENTO).default('media'),
    titulo: z.string().trim().min(3).max(160),
    descripcion: z.string().trim().max(4000).nullable().optional(),
    fechaProgramada: fechaIsoSchema.nullable().optional(),
    fechaInicio: fechaIsoSchema.nullable().optional(),
    fechaFin: fechaIsoSchema.nullable().optional(),
    proximoMantenimiento: fechaIsoSchema.nullable().optional(),
    idProveedor: uuidSchema.nullable().optional(),
    tecnicoResponsable: z.string().trim().max(120).nullable().optional(),
    costo: z.number().min(0).max(999_999_999_999).nullable().optional(),
    moneda: z.enum(MONEDAS_ACTIVO).default('ARS'),
    resolucion: z.string().trim().max(4000).nullable().optional(),
    actualizarEstadoActivo: z.boolean().default(true),
    idArchivos: z.array(uuidSchema).max(5).optional(),
  })
  .strict();

export const actualizarMantenimientoBody = crearMantenimientoBody
  .omit({ idActivo: true })
  .partial()
  .strict();

// ---------------------------------------------------------------------
// Imputaciones (historico con comentarios y fotos)
// ---------------------------------------------------------------------
export const listarImputacionesQuery = z
  .object({
    idActivo: uuidSchema.optional(),
    tipo: z.enum(TIPOS_IMPUTACION).optional(),
    idPartner: uuidSchema.optional(),
    idUsuarioResponsable: uuidSchema.optional(),
    idCuenta: uuidSchema.optional(),
    busqueda: z.string().trim().max(120).optional(),
    pagina: enteroPositivoQuery(1, 1000),
    porPagina: enteroPositivoQuery(25, 100),
  })
  .strict();

export const crearImputacionBody = z
  .object({
    idActivo: uuidSchema,
    tipo: z.enum(TIPOS_IMPUTACION),
    fecha: z.string().datetime({ offset: true }).optional(),
    fechaDevolucionEstimada: fechaIsoSchema.nullable().optional(),
    idPartner: uuidSchema.nullable().optional(),
    idUsuarioResponsable: uuidSchema.nullable().optional(),
    responsableExterno: z.string().trim().max(120).nullable().optional(),
    idCuenta: uuidSchema.nullable().optional(),
    idUbicacion: uuidSchema.nullable().optional(),
    condicionRegistrada: z.enum(CONDICIONES_ACTIVO).nullable().optional(),
    comentario: z.string().trim().min(2, 'Ingresá un comentario o detalle').max(4000),
    idArchivos: z.array(uuidSchema).max(5).optional(),
  })
  .strict();

export type ListarActivosQuery = z.infer<typeof listarActivosQuery>;
export type CrearActivoBody = z.infer<typeof crearActivoBody>;
export type ActualizarActivoBody = z.infer<typeof actualizarActivoBody>;
export type CrearCategoriaBody = z.infer<typeof crearCategoriaBody>;
export type ActualizarCategoriaBody = z.infer<typeof actualizarCategoriaBody>;
export type CrearUbicacionBody = z.infer<typeof crearUbicacionBody>;
export type ActualizarUbicacionBody = z.infer<typeof actualizarUbicacionBody>;
export type GuardarConfigQrBody = z.infer<typeof guardarConfigQrBody>;
export type ListarMantenimientosQuery = z.infer<typeof listarMantenimientosQuery>;
export type CrearMantenimientoBody = z.infer<typeof crearMantenimientoBody>;
export type ActualizarMantenimientoBody = z.infer<typeof actualizarMantenimientoBody>;
export type ListarImputacionesQuery = z.infer<typeof listarImputacionesQuery>;
export type CrearImputacionBody = z.infer<typeof crearImputacionBody>;
