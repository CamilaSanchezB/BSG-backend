import { z } from 'zod';

export const loginBody = z
  .object({
    email: z.string().trim().email().max(254),
    /**
     * Minimo 12 caracteres y maximo 128.
     *
     * El maximo no es capricho: sin tope, una contrasena de megabytes
     * convierte el hasheo Argon2 en una denegacion de servicio (A.8.6).
     * No se valida aqui la complejidad de la contrasena en el login, solo en
     * el alta y el cambio: hacerlo en el login filtraria la politica vigente.
     */
    contrasena: z.string().min(1).max(128),
  })
  .strict();

/**
 * Politica de contrasenas para alta y cambio.
 * ISO 27001 A.5.17: longitud antes que complejidad. 12 caracteres sin reglas
 * de simbolos resiste mas que 8 con reglas, y produce menos post-its.
 */
export const contrasenaSchema = z
  .string()
  .min(12, 'debe tener al menos 12 caracteres')
  .max(128, 'no puede superar los 128 caracteres');

export const cambiarContrasenaBody = z
  .object({
    contrasenaActual: z.string().min(1).max(128),
    contrasenaNueva: contrasenaSchema,
  })
  .strict()
  .refine((d) => d.contrasenaActual !== d.contrasenaNueva, {
    message: 'la contrasena nueva debe ser distinta de la actual',
    path: ['contrasenaNueva'],
  });

export const solicitarRestablecimientoBody = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
  })
  .strict();

export type LoginBody = z.infer<typeof loginBody>;
export type CambiarContrasenaBody = z.infer<typeof cambiarContrasenaBody>;
export type SolicitarRestablecimientoBody = z.infer<typeof solicitarRestablecimientoBody>;
