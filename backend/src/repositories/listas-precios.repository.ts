/**
 * Capa de datos de listas de precios.
 *
 * La relacion con la lista base es PERMANENTE (decision del usuario): una
 * lista creada "copiando de" otra queda relacionada con ella, un cambio en la
 * base se refleja en las hijas, y la hija puede tener sus propias filas para
 * los productos que sobreescriba.
 *
 * Por eso `id_lista_base` sigue siendo ON DELETE RESTRICT y por eso aqui se
 * cuentan las hijas: una lista con hijas no se puede dar de baja sin dejarlas
 * sin de donde resolver sus precios.
 *
 * La resolucion de precios en si no vive aqui todavia: el modulo se pidio sin
 * el detalle.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

export interface ListaBase {
  idListaPrecio: string;
  codigo: string;
}

export interface ListaPrecio {
  idListaPrecio: string;
  codigo: string;
  descripcion: string;
  clasificacion: string;
  activo: boolean;
  /** Factor sobre los precios heredados de la base. */
  valorUm: number | null;
  /** Productos con precio propio cargado en ESTA lista. */
  cantidadProductos: number;
  /** Listas que heredan de esta. Si es > 0, no se puede dar de baja. */
  cantidadHijas: number;
  listaBase: ListaBase | null;
  fechaCreacion: string;
  fechaActualizacion: string;
}

export interface FiltroListas {
  busqueda?: string | undefined;
  clasificacion?: string | undefined;
  activo?: boolean | undefined;
  limite: number;
  desplazamiento: number;
}

function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

interface FilaLista {
  id_lista_precio: string;
  codigo: string;
  descripcion: string;
  clasificacion: string;
  activo: boolean;
  valor_um: string | null;
  cantidad_productos: string;
  cantidad_hijas: string;
  base_id: string | null;
  base_codigo: string | null;
  fecha_creacion: Date;
  fecha_actualizacion: Date;
}

const SELECT_LISTA = `
              l.id_lista_precio, l.codigo, l.descripcion,
              l.clasificacion::text AS clasificacion,
              l.activo, l.valor_um,
              (SELECT count(*) FROM productos_listas_precios plp
                WHERE plp.id_lista_precio = l.id_lista_precio) AS cantidad_productos,
              (SELECT count(*) FROM listas_precios h
                WHERE h.id_lista_base = l.id_lista_precio)      AS cantidad_hijas,
              b.id_lista_precio AS base_id,
              b.codigo          AS base_codigo,
              l.fecha_creacion,
              date_trunc('milliseconds', l.fecha_actualizacion) AS fecha_actualizacion`;

const FROM_LISTA = `
         FROM listas_precios l
         LEFT JOIN listas_precios b ON b.id_lista_precio = l.id_lista_base`;

function mapear(f: FilaLista): ListaPrecio {
  return {
    idListaPrecio: f.id_lista_precio,
    codigo: f.codigo,
    descripcion: f.descripcion,
    clasificacion: f.clasificacion,
    activo: f.activo,
    /* numeric llega como string del driver: se convierte explicitamente para
       que el cliente reciba un numero y no "1.00". */
    valorUm: f.valor_um === null ? null : Number(f.valor_um),
    cantidadProductos: Number(f.cantidad_productos),
    cantidadHijas: Number(f.cantidad_hijas),
    listaBase:
      f.base_id && f.base_codigo
        ? { idListaPrecio: f.base_id, codigo: f.base_codigo }
        : null,
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const listasPreciosRepository = {
  async listar(
    filtro: FiltroListas,
  ): Promise<{ total: number; items: ListaPrecio[] }> {
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<FilaLista & { total: string }>(
      `SELECT count(*) OVER () AS total,${SELECT_LISTA}
       ${FROM_LISTA}
        WHERE ($1::text IS NULL
               OR l.codigo ILIKE $1 ESCAPE '\\'
               OR l.descripcion ILIKE $1 ESCAPE '\\')
          AND ($2::text IS NULL OR l.clasificacion::text = $2)
          AND ($3::boolean IS NULL OR l.activo = $3)
        ORDER BY l.codigo
        LIMIT $4 OFFSET $5`,
      [
        patron,
        filtro.clasificacion ?? null,
        filtro.activo ?? null,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(mapear),
    };
  },

  async obtenerPorId(idLista: string): Promise<ListaPrecio | null> {
    const { rows } = await query<FilaLista>(
      `SELECT ${SELECT_LISTA} ${FROM_LISTA} WHERE l.id_lista_precio = $1`,
      [idLista],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async codigoTomado(codigo: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM listas_precios
        WHERE lower(codigo) = lower($1)
          AND ($2::uuid IS NULL OR id_lista_precio <> $2)`,
      [codigo, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(
    cliente: PoolClient,
    datos: {
      codigo: string;
      descripcion: string;
      clasificacion: string;
      idListaBase: string | null;
      valorUm: number | null;
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_lista_precio: string }>(
      `INSERT INTO listas_precios
              (codigo, descripcion, clasificacion, id_lista_base, valor_um)
       VALUES ($1, $2, $3::clasificacion_lista_precio, $4, $5)
       RETURNING id_lista_precio`,
      [
        datos.codigo,
        datos.descripcion,
        datos.clasificacion,
        datos.idListaBase,
        datos.valorUm,
      ],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de lista no devolvio fila');
    return f.id_lista_precio;
  },

  /**
   * Copia las filas de precios de una lista a otra.
   *
   * Se usa al crear una lista a partir de otra: la hija arranca con una copia
   * del detalle y desde ahi puede sobreescribir lo que necesite. Los
   * productos que no toque siguen resolviendose desde la base.
   *
   * Hoy no copia nada porque `productos_listas_precios` esta vacia, pero la
   * operacion queda escrita para cuando exista la grilla.
   */
  async copiarDetalle(
    cliente: PoolClient,
    idOrigen: string,
    idDestino: string,
  ): Promise<number> {
    const { rowCount } = await cliente.query(
      `INSERT INTO productos_listas_precios
              (id_producto, id_lista_precio, cantidad_um, precio)
       SELECT plp.id_producto, $2, plp.cantidad_um, plp.precio
         FROM productos_listas_precios plp
        WHERE plp.id_lista_precio = $1
       ON CONFLICT (id_producto, id_lista_precio) DO NOTHING`,
      [idOrigen, idDestino],
    );
    return rowCount ?? 0;
  },

  /** Devuelve false si el testigo de concurrencia no coincide. */
  async actualizar(
    idLista: string,
    cambios: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      valorUm?: number | null | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const tocaValorUm = cambios.valorUm !== undefined;

    const { rowCount } = await query(
      `UPDATE listas_precios
          SET codigo      = coalesce($2, codigo),
              descripcion = coalesce($3, descripcion),
              activo      = coalesce($4, activo),
              valor_um    = CASE WHEN $5::boolean THEN $6::numeric ELSE valor_um END
        WHERE id_lista_precio = $1
          AND ($7::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $7::timestamptz))`,
      [
        idLista,
        cambios.codigo ?? null,
        cambios.descripcion ?? null,
        cambios.activo ?? null,
        tocaValorUm,
        tocaValorUm ? cambios.valorUm : null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },

  /** Partners que tienen esta lista asignada. La FK es RESTRICT. */
  async partnersQueLaUsan(idLista: string): Promise<number> {
    const { rows } = await query<{ total: string }>(
      `SELECT count(*) AS total FROM partners WHERE id_lista_precio = $1`,
      [idLista],
    );
    return rows[0] ? Number(rows[0].total) : 0;
  },
};
