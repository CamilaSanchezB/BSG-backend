/** Esquemas de entrada de los datos fiscales de la empresa emisora. */
import { z } from 'zod';

export const condicionIvaSchema = z.enum([
  'responsable inscripto',
  'monotributista',
  'consumidor final',
  'exento',
]);

/** Acepta 11 digitos con o sin guiones/espacios y normaliza a 11 digitos. */
const cuitSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[-\s]/g, ''))
  .refine((v) => /^[0-9]{11}$/.test(v), {
    message: 'debe tener exactamente 11 digitos',
  });

export const actualizarDatosEmpresaBody = z
  .object({
    razonSocial: z.string().trim().min(2).max(120).optional(),
    cuit: cuitSchema.nullable().optional(),
    domicilioComercial: z.string().trim().min(2).max(200).nullable().optional(),
    condicionIva: condicionIvaSchema.nullable().optional(),
    ingresosBrutos: z.string().trim().min(1).max(60).nullable().optional(),
    fechaInicioActividades: z
      .string()
      .date('debe ser una fecha AAAA-MM-DD')
      .nullable()
      .optional(),
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.razonSocial !== undefined ||
      d.cuit !== undefined ||
      d.domicilioComercial !== undefined ||
      d.condicionIva !== undefined ||
      d.ingresosBrutos !== undefined ||
      d.fechaInicioActividades !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export type ActualizarDatosEmpresaBody = z.infer<typeof actualizarDatosEmpresaBody>;
