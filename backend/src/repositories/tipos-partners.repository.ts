/**
 * Capa de datos de tipos de partners y sus esquemas dinamicos.
 */
import { query } from '../config/db.js';
import type { DefinicionCampo } from '../schemas/tipos-partners.schema.js';

export interface TipoPartner {
  idTipoPartner: string;
  codigo: string;
  descripcion: string;
  activo: boolean;
  generaFacturaRecurrente: boolean;
  esquemaCampos: DefinicionCampo[];
  cantidadPartners: number;
  fechaCreacion: string;
  fechaActualizacion: string;
}

interface FilaTipoPartner {
  id_tipo_partner: string;
  codigo: string;
  descripcion: string;
  activo: boolean;
  genera_factura_recurrente: boolean;
  esquema_campos: DefinicionCampo[] | null;
  cantidad_partners: string;
  fecha_creacion: Date;
  fecha_actualizacion: Date;
}

function mapear(f: FilaTipoPartner): TipoPartner {
  return {
    idTipoPartner: f.id_tipo_partner,
    codigo: f.codigo,
    descripcion: f.descripcion,
    activo: f.activo,
    generaFacturaRecurrente: f.genera_factura_recurrente,
    esquemaCampos: Array.isArray(f.esquema_campos) ? f.esquema_campos : [],
    cantidadPartners: Number(f.cantidad_partners),
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

const SELECT_BASE = `
  SELECT tp.id_tipo_partner,
         tp.codigo,
         tp.descripcion,
         tp.activo,
         tp.genera_factura_recurrente,
         tp.esquema_campos,
         (SELECT count(*) FROM partners p WHERE p.id_tipo_partner = tp.id_tipo_partner) AS cantidad_partners,
         tp.fecha_creacion,
         tp.fecha_actualizacion
    FROM tipos_partners tp`;

export const tiposPartnersRepository = {
  async listar(soloActivos?: boolean): Promise<TipoPartner[]> {
    const { rows } = await query<FilaTipoPartner>(
      `${SELECT_BASE}
        WHERE ($1::boolean IS NULL OR tp.activo = $1)
        ORDER BY tp.descripcion ASC`,
      [soloActivos ?? null],
    );
    return rows.map(mapear);
  },

  async obtenerPorId(idTipoPartner: string): Promise<TipoPartner | null> {
    const { rows } = await query<FilaTipoPartner>(
      `${SELECT_BASE}
        WHERE tp.id_tipo_partner = $1`,
      [idTipoPartner],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async codigoTomado(codigo: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1
         FROM tipos_partners
        WHERE lower(codigo) = lower($1)
          AND ($2::uuid IS NULL OR id_tipo_partner <> $2)`,
      [codigo, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(datos: {
    codigo: string;
    descripcion: string;
    activo: boolean;
    generaFacturaRecurrente: boolean;
    esquemaCampos: DefinicionCampo[];
  }): Promise<string> {
    const { rows } = await query<{ id_tipo_partner: string }>(
      `INSERT INTO tipos_partners
              (codigo, descripcion, activo, genera_factura_recurrente, esquema_campos)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id_tipo_partner`,
      [
        datos.codigo,
        datos.descripcion,
        datos.activo,
        datos.generaFacturaRecurrente,
        JSON.stringify(datos.esquemaCampos),
      ],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de tipo_partner no devolvio fila');
    return f.id_tipo_partner;
  },

  async actualizar(
    idTipoPartner: string,
    cambios: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      generaFacturaRecurrente?: boolean | undefined;
      esquemaCampos?: DefinicionCampo[] | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE tipos_partners
          SET codigo                    = coalesce($2, codigo),
              descripcion               = coalesce($3, descripcion),
              activo                    = coalesce($4, activo),
              genera_factura_recurrente = coalesce($5, genera_factura_recurrente),
              esquema_campos            = CASE WHEN $6::boolean THEN $7::jsonb ELSE esquema_campos END
        WHERE id_tipo_partner = $1`,
      [
        idTipoPartner,
        cambios.codigo ?? null,
        cambios.descripcion ?? null,
        cambios.activo ?? null,
        cambios.generaFacturaRecurrente ?? null,
        cambios.esquemaCampos !== undefined,
        cambios.esquemaCampos !== undefined ? JSON.stringify(cambios.esquemaCampos) : '[]',
      ],
    );
    return (rowCount ?? 0) > 0;
  },

  async eliminar(idTipoPartner: string): Promise<boolean> {
    const { rowCount } = await query(
      `DELETE FROM tipos_partners WHERE id_tipo_partner = $1`,
      [idTipoPartner],
    );
    return (rowCount ?? 0) > 0;
  },
};
