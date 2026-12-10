/**
 * Capa de datos del catalogo de areas.
 */
import { query } from '../config/db.js';

export interface AreaResumen {
  idArea: string;
  nombre: string;
}

export interface Area {
  idArea: string;
  nombre: string;
  descripcion: string | null;
  orden: number;
  activo: boolean;
  /** Tickets que la referencian. Decide si se puede borrar. */
  cantidadTickets: number;
  /** Usuarios que la tienen como predeterminada. Decide si se puede borrar. */
  cantidadUsuarios: number;
  fechaActualizacion: string;
}

interface FilaArea {
  id_area: string;
  nombre: string;
  descripcion: string | null;
  orden: number;
  activo: boolean;
  cantidad_tickets: string;
  cantidad_usuarios: string;
  fecha_actualizacion: Date;
}

const SELECT_AREA = `
              a.id_area,
              a.nombre,
              a.descripcion,
              a.orden,
              a.activo,
              date_trunc('milliseconds', a.fecha_actualizacion) AS fecha_actualizacion,
              (SELECT count(*) FROM tickets t
                WHERE t.id_area = a.id_area) AS cantidad_tickets,
              (SELECT count(*) FROM usuarios u
                WHERE u.id_area_predeterminada = a.id_area) AS cantidad_usuarios`;

function mapear(f: FilaArea): Area {
  return {
    idArea: f.id_area,
    nombre: f.nombre,
    descripcion: f.descripcion,
    orden: f.orden,
    activo: f.activo,
    cantidadTickets: Number(f.cantidad_tickets),
    cantidadUsuarios: Number(f.cantidad_usuarios),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const areasRepository = {
  /** Catalogo completo, sin paginar: son pocas y las pantallas las quieren todas. */
  async listar(soloActivas: boolean): Promise<Area[]> {
    const { rows } = await query<FilaArea>(
      `SELECT ${SELECT_AREA}
         FROM areas a
        WHERE ($1::boolean IS FALSE OR a.activo)
        ORDER BY a.orden, lower(a.nombre)`,
      [soloActivas],
    );
    return rows.map(mapear);
  },

  async obtenerPorId(idArea: string): Promise<Area | null> {
    const { rows } = await query<FilaArea>(
      `SELECT ${SELECT_AREA} FROM areas a WHERE a.id_area = $1`,
      [idArea],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async nombreTomado(nombre: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM areas
        WHERE lower(nombre) = lower($1)
          AND ($2::uuid IS NULL OR id_area <> $2)`,
      [nombre, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(datos: {
    nombre: string;
    descripcion: string | null;
    orden: number;
  }): Promise<string> {
    const { rows } = await query<{ id_area: string }>(
      `INSERT INTO areas (nombre, descripcion, orden)
       VALUES ($1, $2, $3)
       RETURNING id_area`,
      [datos.nombre, datos.descripcion, datos.orden],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de area no devolvio fila');
    return f.id_area;
  },

  /** Devuelve false si el testigo de concurrencia no coincide. */
  async actualizar(
    idArea: string,
    cambios: {
      nombre?: string | undefined;
      descripcion?: string | null | undefined;
      orden?: number | undefined;
      activo?: boolean | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const tocaDescripcion = cambios.descripcion !== undefined;

    const { rowCount } = await query(
      `UPDATE areas
          SET nombre      = coalesce($2, nombre),
              descripcion = CASE WHEN $3::boolean THEN $4::varchar ELSE descripcion END,
              orden       = coalesce($5, orden),
              activo      = coalesce($6, activo)
        WHERE id_area = $1
          AND ($7::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $7::timestamptz))`,
      [
        idArea,
        cambios.nombre ?? null,
        tocaDescripcion,
        tocaDescripcion ? cambios.descripcion : null,
        cambios.orden ?? null,
        cambios.activo ?? null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },

  async eliminar(idArea: string): Promise<void> {
    await query(`DELETE FROM areas WHERE id_area = $1`, [idArea]);
  },
};
