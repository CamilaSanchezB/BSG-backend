import { z } from 'zod';

const uuidSchema = z.string().uuid('debe ser un UUID valido');

export const listarPartnersQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(50),
    /** Texto libre sobre razon social y codigo. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    /**
     * Por defecto solo clientes: el uso principal de este listado es poblar
     * el selector de cliente del alta de tickets, y un proveedor no deberia
     * aparecer ahi. Se puede pedir `proveedor` explicitamente.
     */
    clasificacion: z.enum(['cliente', 'proveedor']).default('cliente'),
  })
  .strict();

export const partnerIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const actualizarPartnerBody = z
  .object({
    idListaPrecio: uuidSchema,
  })
  .strict();

export type ListarPartnersQuery = z.infer<typeof listarPartnersQuery>;
export type PartnerIdParams = z.infer<typeof partnerIdParams>;
export type ActualizarPartnerBody = z.infer<typeof actualizarPartnerBody>;
