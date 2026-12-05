import { z } from 'zod';

export const listarAgentesQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(50),
    busqueda: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type ListarAgentesQuery = z.infer<typeof listarAgentesQuery>;
