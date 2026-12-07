/**
 * Capa de datos de productos.
 *
 * Nota sobre `compra` / `venta` / `inventario`: en la base son BOOLEAN de
 * verdad desde la migracion 003. Antes eran BIT(1), que el driver de Node
 * entrega como la CADENA "0" o "1" — y en JavaScript `Boolean("0") === true`,
 * asi que un producto sin ninguna marca llegaba al cliente marcado en las
 * tres, sin un solo error en ningun log. Si alguien vuelve a tocar el tipo de
 * esas columnas, ese bug vuelve.
 */
import { query } from '../config/db.js';

export interface UnidadDeProducto {
  idUnidad: string;
  codigo: string;
  descripcion: string;
  simbolo: string;
}

export interface Producto {
  idProducto: string;
  codigo: string;
  descripcion: string;
  tipo: string;
  activo: boolean;
  compra: boolean;
  venta: boolean;
  inventario: boolean;
  unidadMedida: UnidadDeProducto;
  /** Veces que aparece en un comprobante. Decide si el codigo es editable. */
  vecesFacturado: number;
  fechaCreacion: string;
  fechaActualizacion: string;
}

export interface FiltroProductos {
  busqueda?: string | undefined;
  activo?: boolean | undefined;
  tipo?: string | undefined;
  compra?: boolean | undefined;
  venta?: boolean | undefined;
  inventario?: boolean | undefined;
  limite: number;
  desplazamiento: number;
}

/** Neutraliza los comodines de LIKE del texto que escribe el usuario. */
function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

interface FilaProducto {
  id_producto: string;
  codigo: string;
  descripcion: string;
  tipo: string;
  activo: boolean;
  compra: boolean;
  venta: boolean;
  inventario: boolean;
  id_unidad_medida: string;
  unidad_codigo: string;
  unidad_descripcion: string;
  unidad_simbolo: string;
  veces_facturado: string;
  fecha_creacion: Date;
  fecha_actualizacion: Date;
}

const SELECT_PRODUCTO = `
              p.id_producto, p.codigo, p.descripcion, p.tipo::text AS tipo,
              p.activo, p.compra, p.venta, p.inventario,
              p.id_unidad_medida,
              u.codigo      AS unidad_codigo,
              u.descripcion AS unidad_descripcion,
              u.simbolo     AS unidad_simbolo,
              (SELECT count(*) FROM detalle_comprobantes dc
                WHERE dc.id_producto = p.id_producto) AS veces_facturado,
              p.fecha_creacion,
              date_trunc('milliseconds', p.fecha_actualizacion) AS fecha_actualizacion`;

const FROM_PRODUCTO = `
         FROM productos p
         JOIN unidades_medida u ON u.id_unidad_medida = p.id_unidad_medida`;

function mapear(f: FilaProducto): Producto {
  return {
    idProducto: f.id_producto,
    codigo: f.codigo,
    descripcion: f.descripcion,
    tipo: f.tipo,
    activo: f.activo,
    /* Ya son booleanos nativos: no hay conversion que olvidarse de hacer. */
    compra: f.compra,
    venta: f.venta,
    inventario: f.inventario,
    unidadMedida: {
      idUnidad: f.id_unidad_medida,
      codigo: f.unidad_codigo,
      descripcion: f.unidad_descripcion,
      simbolo: f.unidad_simbolo,
    },
    vecesFacturado: Number(f.veces_facturado),
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const productosRepository = {
  async listar(
    filtro: FiltroProductos,
  ): Promise<{ total: number; items: Producto[] }> {
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<FilaProducto & { total: string }>(
      `SELECT count(*) OVER () AS total,${SELECT_PRODUCTO}
       ${FROM_PRODUCTO}
        WHERE ($1::text IS NULL
               OR p.codigo ILIKE $1 ESCAPE '\\'
               OR p.descripcion ILIKE $1 ESCAPE '\\')
          AND ($2::boolean IS NULL OR p.activo = $2)
          AND ($3::text IS NULL OR p.tipo::text = $3)
          AND ($4::boolean IS NULL OR p.compra = $4)
          AND ($5::boolean IS NULL OR p.venta = $5)
          AND ($6::boolean IS NULL OR p.inventario = $6)
        ORDER BY p.codigo
        LIMIT $7 OFFSET $8`,
      [
        patron,
        filtro.activo ?? null,
        filtro.tipo ?? null,
        filtro.compra ?? null,
        filtro.venta ?? null,
        filtro.inventario ?? null,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(mapear),
    };
  },

  async obtenerPorId(idProducto: string): Promise<Producto | null> {
    const { rows } = await query<FilaProducto>(
      `SELECT ${SELECT_PRODUCTO} ${FROM_PRODUCTO} WHERE p.id_producto = $1`,
      [idProducto],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async codigoTomado(codigo: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM productos
        WHERE lower(codigo) = lower($1)
          AND ($2::uuid IS NULL OR id_producto <> $2)`,
      [codigo, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(datos: {
    codigo: string;
    descripcion: string;
    tipo: string;
    idUnidadMedida: string;
    compra: boolean;
    venta: boolean;
    inventario: boolean;
  }): Promise<string> {
    const { rows } = await query<{ id_producto: string }>(
      `INSERT INTO productos
              (codigo, descripcion, tipo, id_unidad_medida, compra, venta, inventario)
       VALUES ($1, $2, $3::tipo_producto, $4, $5, $6, $7)
       RETURNING id_producto`,
      [
        datos.codigo,
        datos.descripcion,
        datos.tipo,
        datos.idUnidadMedida,
        datos.compra,
        datos.venta,
        datos.inventario,
      ],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de producto no devolvio fila');
    return f.id_producto;
  },

  /** Devuelve false si el testigo de concurrencia no coincide. */
  async actualizar(
    idProducto: string,
    cambios: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      tipo?: string | undefined;
      idUnidadMedida?: string | undefined;
      activo?: boolean | undefined;
      compra?: boolean | undefined;
      venta?: boolean | undefined;
      inventario?: boolean | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE productos
          SET codigo           = coalesce($2, codigo),
              descripcion      = coalesce($3, descripcion),
              tipo             = coalesce($4::tipo_producto, tipo),
              id_unidad_medida = coalesce($5::uuid, id_unidad_medida),
              activo           = coalesce($6, activo),
              compra           = coalesce($7, compra),
              venta            = coalesce($8, venta),
              inventario       = coalesce($9, inventario)
        WHERE id_producto = $1
          AND ($10::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $10::timestamptz))`,
      [
        idProducto,
        cambios.codigo ?? null,
        cambios.descripcion ?? null,
        cambios.tipo ?? null,
        cambios.idUnidadMedida ?? null,
        cambios.activo ?? null,
        cambios.compra ?? null,
        cambios.venta ?? null,
        cambios.inventario ?? null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },
};
