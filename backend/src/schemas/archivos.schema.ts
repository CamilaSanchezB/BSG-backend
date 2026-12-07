import { z } from 'zod';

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

export type ArchivoIdParams = z.infer<typeof archivoIdParams>;
