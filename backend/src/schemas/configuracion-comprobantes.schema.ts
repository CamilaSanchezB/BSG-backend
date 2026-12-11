/**
 * Esquemas de entrada de la configuracion de comprobantes.
 *
 * Que es editable y que no sale del pedido, y tiene una logica: se edita lo
 * que es una PREFERENCIA (que proponer en el alta, si numerar solo, si el
 * tipo se puede usar) y no lo que es un DATO del tipo (`descripcion`, `orden`
 * y `signo`). El `signo` sobre todo: que una nota de credito resta no es algo
 * que se configure, y dejarlo editable invita a romper el saldo del partner
 * desde una pantalla de preferencias.
 */
import { z } from 'zod';

import { letraComprobante, tipoComprobante } from './comprobantes.schema.js';

export const tipoParams = z.object({ tipo: tipoComprobante }).strict();

export const serieIdParams = z
  .object({ id: z.string().uuid('debe ser un UUID valido') })
  .strict();

/** Igual que en el alta: 1-5 digitos, normalizado a 5. */
const puntoVentaPorOmision = z
  .string()
  .trim()
  .regex(/^[0-9]{1,5}$/, 'solo digitos, hasta 5')
  .transform((v) => v.padStart(5, '0'));

/**
 * Edicion de un tipo.
 *
 * Los tres campos anulables se distinguen entre "no lo mandes" (no se toca) y
 * `null` (se borra la propuesta): `.nullable().optional()` es exactamente esa
 * distincion, y el repositorio la respeta con un CASE y no con un coalesce.
 */
export const actualizarTipoBody = z
  .object({
    /**
     * El nombre que se muestra.
     *
     * Era de solo lectura y se abrio a proposito: de los nueve nombres que la
     * migracion 007 sembro, cuatro estaban mal —los habiamos inferido entre el
     * backend y el panel— y corregirlos costo una pregunta a la usuaria y dos
     * migraciones. Editable, el proximo nombre mal lo arregla ella en la
     * pantalla.
     *
     * El minimo de 2 con `trim` no es un capricho: el `coalesce` al codigo
     * del listado cubre la fila ausente, no una descripcion vacia guardada a
     * proposito, y eso dejaria el listado con etiquetas en blanco. El CHECK
     * `tc_descripcion_chk` tambien lo rechaza; aca se traduce a un 400 con
     * campo en vez de un 500.
     */
    descripcion: z.string().trim().min(2).max(60).optional(),
    activo: z.boolean().optional(),
    letraPorOmision: letraComprobante.nullable().optional(),
    letraFija: z.boolean().optional(),
    puntoVentaPorOmision: puntoVentaPorOmision.nullable().optional(),
    porcentajeIvaPorOmision: z.number().min(0).max(100).nullable().optional(),
    plazoVencimientoDias: z.number().int().min(0).max(3650).nullable().optional(),
    loNumeraElSistema: z.boolean().optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.descripcion !== undefined ||
      d.activo !== undefined ||
      d.letraPorOmision !== undefined ||
      d.letraFija !== undefined ||
      d.puntoVentaPorOmision !== undefined ||
      d.porcentajeIvaPorOmision !== undefined ||
      d.plazoVencimientoDias !== undefined ||
      d.loNumeraElSistema !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

/**
 * Edicion de una serie.
 *
 * `proximoNumero` tiene el tope en 99999999 y no en 100000000: lo que se fija
 * es el numero que se va a ASIGNAR, y el 100000000 no cabe en la columna
 * `numero` del comprobante. El 100000000 existe solo como estado interno de
 * "serie agotada", al que se llega asignando, no configurando.
 */
export const actualizarSerieBody = z
  .object({
    proximoNumero: z.number().int().min(1).max(99_999_999).optional(),
    activa: z.boolean().optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine((d) => d.proximoNumero !== undefined || d.activa !== undefined, {
    message: 'hay que enviar al menos un campo a modificar',
  });

export type TipoParams = z.infer<typeof tipoParams>;
export type SerieIdParams = z.infer<typeof serieIdParams>;
export type ActualizarTipoBody = z.infer<typeof actualizarTipoBody>;
export type ActualizarSerieBody = z.infer<typeof actualizarSerieBody>;
