/**
 * Esquemas de entrada de listas de precios.
 *
 * `clasificacion` usa las mismas palabras que `clasificacion_partner`
 * (cliente, proveedor) para que no haya dos vocabularios en el sistema.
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
    /** Factor sobre los precios heredados. Solo tiene sentido con base. */
    valorUm: z.coerce.number().min(0).max(99_999_999.99).optional(),
  })
  .strict()
  .refine((d) => d.idListaBase !== undefined || d.valorUm === undefined, {
    message: 'valorUm es el factor sobre la lista base: no tiene sentido sin idListaBase',
    path: ['valorUm'],
  });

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
    valorUm: z.coerce.number().min(0).max(99_999_999.99).nullable().optional(),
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

export type ListarListasQuery = z.infer<typeof listarListasQuery>;
export type ListaIdParams = z.infer<typeof listaIdParams>;
export type CrearListaBody = z.infer<typeof crearListaBody>;
export type ActualizarListaBody = z.infer<typeof actualizarListaBody>;
