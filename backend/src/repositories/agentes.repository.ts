/**
 * Capa de datos de agentes.
 *
 * Solo el subconjunto necesario para poblar el selector de asignacion de
 * tickets. La administracion de usuarios (incluidos los agentes) va por el
 * modulo `usuarios`, que es otra cosa y tiene otro dueno.
 *
 * El campo se llama `idAgente` y no `idUsuario` a proposito: es exactamente
 * el valor que acepta `PATCH /tickets/:id` en su campo `idAgente`, igual
 * criterio que `idCliente` en /partners.
 */
import { query } from '../config/db.js';

export interface AgenteOpcion {
  idAgente: string;
  nombre: string;
  email: string;
}

/** Neutraliza los comodines de LIKE del texto que escribe el usuario. */
function escaparLike(texto: string): string {
  return texto.replace(/([\%_])/g, '\$1');
}

export const agentesRepository = {
  async listar(filtro: {
    busqueda?: string | undefined;
    limite: number;
    desplazamiento: number;
  }): Promise<{ total: number; items: AgenteOpcion[] }> {
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<{
      total: string;
      id_agente: string;
      nombre: string;
      email: string;
    }>(
      `SELECT count(*) OVER () AS total,
              a.id_agente,
              u.nombre,
              u.email
         FROM agentes a
         JOIN usuarios u ON u.id_usuario = a.id_usuario
        WHERE a.activo
          AND u.activo
          AND ($1::text IS NULL
               OR u.nombre ILIKE $1 ESCAPE '\'
               OR u.email  ILIKE $1 ESCAPE '\')
        ORDER BY u.nombre
        LIMIT $2 OFFSET $3`,
      [patron, filtro.limite, filtro.desplazamiento],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idAgente: f.id_agente,
        nombre: f.nombre,
        email: f.email,
      })),
    };
  },
};
