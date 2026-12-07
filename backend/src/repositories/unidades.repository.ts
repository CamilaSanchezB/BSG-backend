/**
 * Capa de datos del catalogo de unidades de medida.
 *
 * Existe como catalogo cerrado y no como texto libre porque sin el conviven
 * 'unidad', 'Unidad', 'u.', 'UN' y 'UNIDAD' en la misma columna, y despues no
 * hay forma de agrupar ni totalizar sin limpiar los datos a mano.
 */
import { query } from '../config/db.js';

export interface Unidad {
  idUnidad: string;
  codigo: string;
  descripcion: string;
  /** Abreviatura para mostrar junto a una cantidad ("12 kg"). */
  simbolo: string;
  orden: number;
  activo: boolean;
  /** Las del seed no se borran: hay productos y documentos que las nombran. */
  esDelSistema: boolean;
  /** Productos que la usan. Decide si se puede borrar. */
  cantidadProductos: number;
  fechaActualizacion: string;
}

interface FilaUnidad {
  id_unidad_medida: string;
  codigo: string;
  descripcion: string;
  simbolo: string;
  orden: number;
  activo: boolean;
  es_del_sistema: boolean;
  cantidad_productos: string;
  fecha_actualizacion: Date;
}

const SELECT_UNIDAD = `
              u.id_unidad_medida, u.codigo, u.descripcion, u.simbolo,
              u.orden, u.activo, u.es_del_sistema,
              date_trunc('milliseconds', u.fecha_actualizacion) AS fecha_actualizacion,
              (SELECT count(*) FROM productos p
                WHERE p.id_unidad_medida = u.id_unidad_medida) AS cantidad_productos`;

function mapear(f: FilaUnidad): Unidad {
  return {
    idUnidad: f.id_unidad_medida,
    codigo: f.codigo,
    descripcion: f.descripcion,
    simbolo: f.simbolo,
    orden: f.orden,
    activo: f.activo,
    esDelSistema: f.es_del_sistema,
    cantidadProductos: Number(f.cantidad_productos),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const unidadesRepository = {
  /** Catalogo completo, sin paginar: son pocas y la pantalla las quiere todas. */
  async listar(soloActivas: boolean): Promise<Unidad[]> {
    const { rows } = await query<FilaUnidad>(
      `SELECT ${SELECT_UNIDAD}
         FROM unidades_medida u
        WHERE ($1::boolean IS FALSE OR u.activo)
        ORDER BY u.orden, u.codigo`,
      [soloActivas],
    );
    return rows.map(mapear);
  },

  async obtenerPorId(idUnidad: string): Promise<Unidad | null> {
    const { rows } = await query<FilaUnidad>(
      `SELECT ${SELECT_UNIDAD} FROM unidades_medida u WHERE u.id_unidad_medida = $1`,
      [idUnidad],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async codigoTomado(codigo: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM unidades_medida
        WHERE lower(codigo) = lower($1)
          AND ($2::uuid IS NULL OR id_unidad_medida <> $2)`,
      [codigo, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(datos: {
    codigo: string;
    descripcion: string;
    simbolo: string;
    orden: number;
  }): Promise<string> {
    const { rows } = await query<{ id_unidad_medida: string }>(
      `INSERT INTO unidades_medida (codigo, descripcion, simbolo, orden)
       VALUES ($1, $2, $3, $4)
       RETURNING id_unidad_medida`,
      [datos.codigo, datos.descripcion, datos.simbolo, datos.orden],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de unidad no devolvio fila');
    return f.id_unidad_medida;
  },

  /** Devuelve false si el testigo de concurrencia no coincide. */
  async actualizar(
    idUnidad: string,
    cambios: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      simbolo?: string | undefined;
      orden?: number | undefined;
      activo?: boolean | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE unidades_medida
          SET codigo      = coalesce($2, codigo),
              descripcion = coalesce($3, descripcion),
              simbolo     = coalesce($4, simbolo),
              orden       = coalesce($5, orden),
              activo      = coalesce($6, activo)
        WHERE id_unidad_medida = $1
          AND ($7::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $7::timestamptz))`,
      [
        idUnidad,
        cambios.codigo ?? null,
        cambios.descripcion ?? null,
        cambios.simbolo ?? null,
        cambios.orden ?? null,
        cambios.activo ?? null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },

  async eliminar(idUnidad: string): Promise<void> {
    await query(`DELETE FROM unidades_medida WHERE id_unidad_medida = $1`, [idUnidad]);
  },
};
