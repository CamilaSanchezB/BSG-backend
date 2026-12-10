/**
 * Esquemas de entrada de listas de precios: la cabecera y el detalle.
 *
 * `clasificacion` usa las mismas palabras que `clasificacion_partner`
 * (cliente, proveedor) para que no haya dos vocabularios en el sistema.
 *
 * `valorUm` es el VALOR de la unidad monetaria de la lista, no un factor
 * sobre los precios de la base. Ver la migracion 010: el cambio de
 * significado es lo que hace que `valorUm` ahora se acepte TAMBIEN en una
 * lista sin base — es ahi, en la raiz de la cadena, donde el valor se carga.
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

const booleanoDeQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const clasificacionLista = z.enum(['cliente', 'proveedor']);

/** `varchar(10)` UNIQUE en la base. */
export const codigoLista = z
  .string()
  .trim()
  .min(2)
  .max(10)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'solo letras, digitos, punto, guion y guion bajo; tiene que empezar con letra o digito',
  );

/**
 * Numeros de plata: los decimales que entran tienen que ser los que la
 * columna guarda.
 *
 * `numeric(14,2)` redondea en silencio lo que le sobre, asi que un `10.005`
 * se guardaria como `10.01` y el cliente nunca sabria que el numero que
 * mando no es el que quedo. En un precio eso no es un detalle. La
 * comparacion va con tolerancia porque `10.07 * 100` en punto flotante no da
 * exactamente 1007.
 */
function decimalesHasta(escala: number) {
  const factor = 10 ** escala;
  return (v: number) => Math.abs(v * factor - Math.round(v * factor)) < 1e-6;
}

/** `listas_precios.valor_um` es `numeric(14,2)`, no negativo. */
export const valorUmLista = z.coerce
  .number()
  .min(0)
  .max(999_999_999_999.99)
  .refine(decimalesHasta(2), { message: 'hasta 2 decimales' });

/** `productos_listas_precios.precio` es `numeric(14,2)`, no negativo. */
const precioRenglon = z.coerce
  .number()
  .min(0)
  .max(999_999_999_999.99)
  .refine(decimalesHasta(2), { message: 'hasta 2 decimales' });

/**
 * `productos_listas_precios.cantidad_um` es `numeric(14,4)`, no negativo.
 *
 * El 0 se acepta: "0 unidades monetarias" es un precio valido (producto
 * bonificado), y es distinto de no tener cantidad cargada.
 */
const cantidadUmRenglon = z.coerce
  .number()
  .min(0)
  .max(9_999_999_999.9999)
  .refine(decimalesHasta(4), { message: 'hasta 4 decimales' });

export const tipoPrecio = z.enum(['estatico', 'unidad_monetaria']);

export const listarListasQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    /** Sobre codigo Y descripcion. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    clasificacion: clasificacionLista.optional(),
    /* Sin default: el listado muestra activas e inactivas salvo que se pida
       lo contrario. */
    activo: booleanoDeQuery.optional(),
  })
  .strict();

export const listaIdParams = z.object({ id: uuidSchema }).strict();

export const crearListaBody = z
  .object({
    codigo: codigoLista,
    descripcion: z.string().trim().min(2).max(60),
    clasificacion: clasificacionLista,
    /**
     * Lista de la que hereda precios. La relacion es PERMANENTE: un cambio
     * en la base se refleja en esta lista, salvo en los productos que esta
     * sobreescriba con su propia fila.
     */
    idListaBase: uuidSchema.optional(),
    /**
     * Valor de la unidad monetaria de la lista.
     *
     * Ausente o null = hereda el de la base. En una lista SIN base, ausente
     * significa que todavia no hay con que resolver precios por unidad
     * monetaria, y el detalle no va a aceptar ese tipo de renglon hasta que
     * se cargue.
     */
    valorUm: valorUmLista.nullable().optional(),
  })
  .strict();

/**
 * Edicion parcial.
 *
 * `clasificacion` NO es editable: de ella depende que productos puede
 * contener la lista (compra vs venta), asi que cambiarla volveria incoherente
 * el detalle ya cargado. Si hace falta la otra clasificacion, se crea otra
 * lista.
 *
 * `idListaBase` tampoco: cambiar de quien hereda una lista reescribe en
 * silencio todos los precios que resuelve, y eso no deberia ser un campo de
 * formulario.
 */
export const actualizarListaBody = z
  .object({
    codigo: codigoLista.optional(),
    descripcion: z.string().trim().min(2).max(60).optional(),
    activo: z.boolean().optional(),
    /** null = vuelve a heredar el de la base (o se queda sin valor si no tiene). */
    valorUm: valorUmLista.nullable().optional(),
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
      d.activo !== undefined ||
      d.valorUm !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

/* =====================================================================
 * Detalle: la vinculacion con productos
 * ===================================================================== */

export const listarRenglonesQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(200).default(50),
    /** Sobre codigo Y descripcion del producto. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    tipoPrecio: tipoPrecio.optional(),
    /** true = esconde las filas heredadas y deja solo las propias. */
    soloPropios: booleanoDeQuery.optional(),
  })
  .strict();

export const renglonParams = z
  .object({ id: uuidSchema, idProducto: uuidSchema })
  .strict();

/**
 * Los dos tipos de precio, como union discriminada.
 *
 * No es un objeto con los dos campos opcionales a proposito: con `strict()`,
 * mandar `cantidadUm` en un renglon `estatico` da `campo_no_permitido` en vez
 * de guardarse en silencio y que despues el CHECK de la base rechace la fila
 * con un error que no nombra el campo. El cliente se entera de cual sobra.
 */
const camposDePrecio = [
  z.object({ tipoPrecio: z.literal('estatico'), precio: precioRenglon }).strict(),
  z
    .object({
      tipoPrecio: z.literal('unidad_monetaria'),
      cantidadUm: cantidadUmRenglon,
    })
    .strict(),
] as const;

/** Body del PUT de un renglon: el producto va en la URL. */
export const guardarRenglonBody = z.discriminatedUnion('tipoPrecio', [...camposDePrecio]);

/**
 * Alta masiva: "traer articulos" a la lista.
 *
 * El tope de 200 es el mismo que el `porPagina` maximo del listado: si la
 * pantalla trae una pagina de productos de una vez, entra en una llamada.
 */
export const altaMasivaRenglonesBody = z
  .object({
    items: z
      .array(
        z.discriminatedUnion('tipoPrecio', [
          camposDePrecio[0].extend({ idProducto: uuidSchema }).strict(),
          camposDePrecio[1].extend({ idProducto: uuidSchema }).strict(),
        ]),
      )
      .min(1)
      .max(200),
  })
  .strict();

export type ListarListasQuery = z.infer<typeof listarListasQuery>;
export type ListaIdParams = z.infer<typeof listaIdParams>;
export type CrearListaBody = z.infer<typeof crearListaBody>;
export type ActualizarListaBody = z.infer<typeof actualizarListaBody>;
export type ListarRenglonesQuery = z.infer<typeof listarRenglonesQuery>;
export type RenglonParams = z.infer<typeof renglonParams>;
export type GuardarRenglonBody = z.infer<typeof guardarRenglonBody>;
export type AltaMasivaRenglonesBody = z.infer<typeof altaMasivaRenglonesBody>;
