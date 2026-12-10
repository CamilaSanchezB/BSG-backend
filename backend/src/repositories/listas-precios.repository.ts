/**
 * Capa de datos de listas de precios (la cabecera; el detalle vive en
 * `listas-precios-detalle.repository.ts`).
 *
 * La relacion con la lista base es PERMANENTE (decision del usuario) y se
 * hereda en dos planos:
 *
 *   * los RENGLONES: un producto sin fila propia se resuelve con la fila de
 *     la base, recursivo;
 *   * el VALOR DE LA UNIDAD MONETARIA: `valor_um` en NULL significa "hereda
 *     el de la base". Cambiar el de la base cambia los precios
 *     `unidad_monetaria` de las hijas que no tengan el propio, y no toca los
 *     precios estaticos.
 *
 * `valor_um` NO es un factor. Lo fue en la documentacion hasta la migracion
 * 010, cuando no existia el detalle; es el VALOR de la unidad monetaria de la
 * lista, y los renglones `unidad_monetaria` guardan cuantas unidades cuesta
 * cada producto.
 *
 * Por eso `id_lista_base` sigue siendo ON DELETE RESTRICT y por eso aqui se
 * cuentan las hijas: una lista con hijas no se puede dar de baja sin dejarlas
 * sin de donde resolver sus precios.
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
  /**
   * Valor de la unidad monetaria DE ESTA LISTA. null = hereda el de la base.
   *
   * Para mostrar el que realmente se usa esta `valorUmEfectivo`: una hija con
   * `valorUm` null no tiene "ningun valor", tiene el de su base.
   */
  valorUm: number | null;
  /** El que se usa de verdad: el propio o, si es null, el de la base. */
  valorUmEfectivo: number | null;
  /** De que lista sale `valorUmEfectivo`. null si es el de esta lista. */
  valorUmHeredadoDe: ListaBase | null;
  /** Productos con precio propio cargado en ESTA lista. */
  cantidadProductos: number;
  /** Productos que la lista resuelve: los propios mas los heredados. */
  cantidadProductosResueltos: number;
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
  valor_um_efectivo: string | null;
  valor_um_origen_id: string | null;
  valor_um_origen_codigo: string | null;
  valor_um_origen_nivel: number | null;
  cantidad_productos: string;
  cantidad_productos_resueltos: string;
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
              um.valor_um AS valor_um_efectivo,
              um.id       AS valor_um_origen_id,
              um.codigo   AS valor_um_origen_codigo,
              um.nivel    AS valor_um_origen_nivel,
              (SELECT count(*) FROM productos_listas_precios plp
                WHERE plp.id_lista_precio = l.id_lista_precio) AS cantidad_productos,
              (SELECT count(DISTINCT plp.id_producto)
                 FROM cadena_lista_precio(l.id_lista_precio) c
                 JOIN productos_listas_precios plp
                   ON plp.id_lista_precio = c.id_lista_precio) AS cantidad_productos_resueltos,
              (SELECT count(*) FROM listas_precios h
                WHERE h.id_lista_base = l.id_lista_precio)      AS cantidad_hijas,
              b.id_lista_precio AS base_id,
              b.codigo          AS base_codigo,
              l.fecha_creacion,
              date_trunc('milliseconds', l.fecha_actualizacion) AS fecha_actualizacion`;

/**
 * El LATERAL resuelve el valor de la unidad monetaria recorriendo la cadena
 * de bases y quedandose con el primero que no sea NULL. `nivel` 0 significa
 * que el valor es el de la lista misma y no uno heredado: con eso el panel
 * puede decir "hereda el valor X de BASE" sin inferirlo.
 */
const FROM_LISTA = `
         FROM listas_precios l
         LEFT JOIN listas_precios b ON b.id_lista_precio = l.id_lista_base
         LEFT JOIN LATERAL (
           SELECT c.id_lista_precio AS id, c.codigo, c.valor_um, c.nivel
             FROM cadena_lista_precio(l.id_lista_precio) c
            WHERE c.valor_um IS NOT NULL
            ORDER BY c.nivel
            LIMIT 1
         ) um ON true`;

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
    valorUmEfectivo:
      f.valor_um_efectivo === null ? null : Number(f.valor_um_efectivo),
    /* nivel 0 = el valor es de esta lista, no heredado. */
    valorUmHeredadoDe:
      f.valor_um_origen_nivel !== null &&
      f.valor_um_origen_nivel > 0 &&
      f.valor_um_origen_id &&
      f.valor_um_origen_codigo
        ? {
            idListaPrecio: f.valor_um_origen_id,
            codigo: f.valor_um_origen_codigo,
          }
        : null,
    cantidadProductos: Number(f.cantidad_productos),
    cantidadProductosResueltos: Number(f.cantidad_productos_resueltos),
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

  /*
   * No hay `copiarDetalle`.
   *
   * Existio hasta la migracion 010: al crear una lista con base le copiaba
   * todas las filas de precios como punto de partida. Con la herencia de
   * renglones implementada, esa copia es lo contrario de lo que se pidio.
   *
   *   * congelaba un snapshot: un producto que la base agrega despues no
   *     llegaba nunca a la hija, aunque la hija no lo hubiera tocado;
   *   * y convertia cada fila heredada en una fila PROPIA, asi que la hija
   *     dejaba de reflejar los cambios de la base justamente en los
   *     productos que nadie habia querido cambiar.
   *
   * Ahora la hija arranca vacia y resuelve todo contra la base. Escribe una
   * fila propia solo cuando alguien sobreescribe ese producto.
   */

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
