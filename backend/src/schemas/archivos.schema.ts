/**
 * Esquemas de entrada de archivos.
 *
 * El explorador se navega por el arbol que definio el usuario:
 *
 *   <cliente>/
 *     comprobantes/<tipo de comprobante>/   (solo los tipos que existen)
 *     tickets/<id de ticket>/
 *
 * Por eso los filtros son los que corresponden a bajar un nivel de ese
 * arbol: `idCliente`, despues `origen`, y despues `tipoComprobante` o
 * `idTicket`.
 */
import { z } from 'zod';

import { FAMILIAS_ARCHIVO } from '../utils/tipos-archivo.js';

export const archivoIdParams = z
  .object({
    id: z.string().uuid('debe ser un UUID valido'),
  })
  .strict();

/** Lista de adjuntos que se vinculan al crear un ticket o una entrada. */
export const idArchivosSchema = z
  .array(z.string().uuid('debe ser un UUID valido'))
  .max(5, 'no se pueden adjuntar mas de 5 archivos por vez')
  .default([]);

/** Espeja el enum `tipo_comprobante` del schema. */
export const tipoComprobante = z.enum([
  'PPTO',
  'R',
  'FC',
  'FCE',
  'NC',
  'NCE',
  'ND',
  'RC',
  'OP',
]);

/** De que cuelga el archivo. Es el primer nivel debajo del cliente. */
export const origenArchivo = z.enum(['ticket', 'comprobante']);

/**
 * Filtros del listado.
 *
 * `desde` / `hasta` son fechas sueltas (no instantes) porque es lo que el
 * panel pone en un `<input type="date">`. `hasta` se interpreta inclusivo:
 * el repositorio compara contra el dia siguiente.
 */
export const listarArchivosQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(30),
    /** Sobre el nombre original del archivo. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    /** Familia, no mime exacto: imagen | documento | planilla | texto | otro. */
    tipo: z.enum(FAMILIAS_ARCHIVO).optional(),
    idCliente: z.string().uuid('debe ser un UUID valido').optional(),
    idTicket: z.string().uuid('debe ser un UUID valido').optional(),
    origen: origenArchivo.optional(),
    tipoComprobante: tipoComprobante.optional(),
    desde: z.string().date('debe ser una fecha AAAA-MM-DD').optional(),
    hasta: z.string().date('debe ser una fecha AAAA-MM-DD').optional(),
  })
  .strict()
  .refine((d) => d.desde === undefined || d.hasta === undefined || d.desde <= d.hasta, {
    message: 'desde no puede ser posterior a hasta',
    path: ['desde'],
  })
  /* Filtrar por ticket y pedir origen=comprobante no devolveria nada nunca.
     Un 400 explica el error; un listado vacio hace pensar que no hay
     archivos. */
  .refine((d) => d.idTicket === undefined || d.origen !== 'comprobante', {
    message: 'idTicket no se puede combinar con origen=comprobante',
    path: ['origen'],
  })
  .refine((d) => d.tipoComprobante === undefined || d.origen !== 'ticket', {
    message: 'tipoComprobante no se puede combinar con origen=ticket',
    path: ['origen'],
  });

/**
 * El arbol no se pagina.
 *
 * Es la lista de carpetas a dibujar, y una carpeta a medias no sirve para
 * navegar. El volumen esta acotado por la cantidad de clientes con archivos,
 * no por la cantidad de archivos.
 */
export const arbolArchivosQuery = z
  .object({
    idCliente: z.string().uuid('debe ser un UUID valido').optional(),
  })
  .strict();

export type ArchivoIdParams = z.infer<typeof archivoIdParams>;
export type ListarArchivosQuery = z.infer<typeof listarArchivosQuery>;
export type ArbolArchivosQuery = z.infer<typeof arbolArchivosQuery>;
