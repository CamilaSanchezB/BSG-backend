/**
 * Esquemas de entrada de productos y unidades de medida.
 *
 * `compra` / `venta` / `inventario` se declaran como `z.boolean()` estricto:
 * no se aceptan `"0"`, `"1"`, `0` ni `1`. En la base ahora son BOOLEAN de
 * verdad, y aceptar las formas laxas reintroduciria por el lado de la entrada
 * el mismo bug que la migracion 003 vino a eliminar.
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

const booleanoDeQuery = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

export const tipoProducto = z.enum(['articulo', 'servicio']);

/** Codigo de producto: `varchar(15)` UNIQUE en la base. */
export const codigoProducto = z
  .string()
  .trim()
  .min(2)
  .max(15)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'solo letras, digitos, punto, guion y guion bajo; tiene que empezar con letra o digito',
  );

// ---------------------------------------------------------------- productos

export const listarProductosQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    /** Sobre codigo Y descripcion. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    /* Sin default: el listado muestra activos e inactivos salvo que se pida
       lo contrario. Esconder los dados de baja hace invisible justo lo que
       hay que revisar antes de volver a usar un codigo. */
    activo: booleanoDeQuery.optional(),
    tipo: tipoProducto.optional(),
    compra: booleanoDeQuery.optional(),
    venta: booleanoDeQuery.optional(),
    inventario: booleanoDeQuery.optional(),
  })
  .strict();

export const productoIdParams = z.object({ id: uuidSchema }).strict();

const marcasBase = {
  compra: z.boolean().default(false),
  venta: z.boolean().default(false),
  inventario: z.boolean().default(false),
};

export const crearProductoBody = z
  .object({
    codigo: codigoProducto,
    descripcion: z.string().trim().min(2).max(500),
    tipo: tipoProducto.default('servicio'),
    idUnidadMedida: uuidSchema,
    ...marcasBase,
  })
  .strict()
  .superRefine((d, ctx) => {
    /* Un servicio no se stockea. La base tambien lo rechaza con un CHECK,
       pero aca el error sale apuntando a la casilla concreta en lugar de
       llegar como un error de restriccion sin campo. */
    if (d.tipo === 'servicio' && d.inventario) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['inventario'],
        message: 'un servicio no se puede marcar como inventariable',
      });
    }
    /* Al menos una marca: un producto que no es de compra, ni de venta, ni de
       inventario no entra en un comprobante ni en una lista de precios, asi
       que no se puede usar en ningun lado. Esto vive solo en la API y no en
       la base, para que un futuro estado de borrador no necesite migracion. */
    if (!d.compra && !d.venta && !d.inventario) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['compra'],
        message: 'hay que marcar al menos una de: compra, venta, inventario',
      });
    }
  });

/**
 * Edicion parcial.
 *
 * `codigo` SI es editable, a diferencia del nombre de rol: aca la FK de
 * `detalle_comprobantes` es por `id_producto`, asi que renombrar el codigo no
 * rompe integridad referencial. Un error de tipeo en un codigo es comun y sin
 * esto no habria forma de corregirlo.
 *
 * `inventario` y `tipo` se validan juntos en el servicio, no aca: la regla
 * depende del estado RESULTANTE y un PATCH parcial puede traer solo uno de
 * los dos.
 */
export const actualizarProductoBody = z
  .object({
    codigo: codigoProducto.optional(),
    descripcion: z.string().trim().min(2).max(500).optional(),
    tipo: tipoProducto.optional(),
    idUnidadMedida: uuidSchema.optional(),
    activo: z.boolean().optional(),
    compra: z.boolean().optional(),
    venta: z.boolean().optional(),
    inventario: z.boolean().optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.codigo !== undefined ||
      d.descripcion !== undefined ||
      d.tipo !== undefined ||
      d.idUnidadMedida !== undefined ||
      d.activo !== undefined ||
      d.compra !== undefined ||
      d.venta !== undefined ||
      d.inventario !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

// ---------------------------------------------------------------- unidades

export const listarUnidadesQuery = z
  .object({
    /** true devuelve solo las activas; por defecto vienen todas. */
    soloActivas: booleanoDeQuery.default('false'),
  })
  .strict();

export const unidadIdParams = z.object({ id: uuidSchema }).strict();

/** Mismo alfabeto que los demas codigos del sistema: no hay que escaparlo. */
export const codigoUnidad = z
  .string()
  .trim()
  .min(1)
  .max(15)
  .regex(
    /^[a-z][a-z0-9_]{0,14}$/,
    'tiene que empezar con minuscula y usar solo minusculas, digitos y _',
  );

export const crearUnidadBody = z
  .object({
    codigo: codigoUnidad,
    descripcion: z.string().trim().min(2).max(60),
    simbolo: z.string().trim().min(1).max(10),
    orden: z.coerce.number().int().min(0).max(32_000).default(0),
  })
  .strict();

export const actualizarUnidadBody = z
  .object({
    codigo: codigoUnidad.optional(),
    descripcion: z.string().trim().min(2).max(60).optional(),
    simbolo: z.string().trim().min(1).max(10).optional(),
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
      d.codigo !== undefined ||
      d.descripcion !== undefined ||
      d.simbolo !== undefined ||
      d.orden !== undefined ||
      d.activo !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export type ListarProductosQuery = z.infer<typeof listarProductosQuery>;
export type ProductoIdParams = z.infer<typeof productoIdParams>;
export type CrearProductoBody = z.infer<typeof crearProductoBody>;
export type ActualizarProductoBody = z.infer<typeof actualizarProductoBody>;
export type ListarUnidadesQuery = z.infer<typeof listarUnidadesQuery>;
export type UnidadIdParams = z.infer<typeof unidadIdParams>;
export type CrearUnidadBody = z.infer<typeof crearUnidadBody>;
export type ActualizarUnidadBody = z.infer<typeof actualizarUnidadBody>;
