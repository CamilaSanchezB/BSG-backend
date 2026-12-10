/**
 * Capa de datos del detalle de listas de precios: la vinculacion con
 * productos.
 *
 * Dos herencias, las dos sobre la misma cadena `id_lista_base` y las dos
 * resueltas por la funcion `cadena_lista_precio` de la migracion 010:
 *
 *   1. EL RENGLON. Un producto se resuelve con la fila propia de la lista y,
 *      si no la tiene, con la de la base (recursivo). `heredado` y
 *      `listaOrigen` dicen de donde salio cada fila.
 *
 *   2. EL VALOR DE LA UNIDAD MONETARIA. `listas_precios.valor_um` en NULL
 *      significa "hereda el de la base". Por eso cambiar el valor de la base
 *      cambia los precios `unidad_monetaria` de todas las hijas que no tengan
 *      el propio — y NO toca los `estatico`, que guardan su numero y punto.
 *
 * El `precioResuelto` lo calcula el SQL y no el cliente, a pedido del panel:
 * si el redondeo se hace en dos lados, el numero que muestra la grilla deja
 * de ser el que guardo el PUT y nadie se entera. `round(cantidad_um *
 * valor_um, 2)` — redondeo de `numeric`, media hacia arriba, dos decimales,
 * los mismos que tiene la columna `precio`.
 *
 * La regla de que una lista de proveedor solo acepta productos de compra y
 * una de cliente solo de venta NO esta como CHECK porque cruza dos tablas.
 * Vive en el servicio, y aqui esta `atributosDeProductos` para alimentarla
 * con una sola consulta en lugar de una por producto.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

export type TipoPrecio = 'estatico' | 'unidad_monetaria';

export interface UnidadDeRenglon {
  idUnidad: string;
  codigo: string;
  descripcion: string;
  simbolo: string;
}

export interface RenglonLista {
  idProducto: string;
  codigo: string;
  descripcion: string;
  /** Un producto dado de baja despues de cargarle precio sigue en la grilla. */
  productoActivo: boolean;
  unidadMedida: UnidadDeRenglon;
  tipoPrecio: TipoPrecio;
  /** Cargado solo en `estatico`. */
  precio: number | null;
  /** Cargado solo en `unidad_monetaria`. */
  cantidadUm: number | null;
  /**
   * Lo que vale el producto en ESTA lista, ya redondeado.
   *
   * null solo si el renglon es `unidad_monetaria` y la lista no resuelve
   * ningun valor de unidad monetaria. El alta y la edicion lo impiden, pero
   * la lectura no puede inventar un numero si alguien dejo la base en ese
   * estado desde la base de datos.
   */
  precioResuelto: number | null;
  /** false = la fila es de esta lista; true = sale de una base. */
  heredado: boolean;
  listaOrigen: { idListaPrecio: string; codigo: string };
  fechaActualizacion: string;
}

export interface ValorUmResuelto {
  /** El valor que se usa hoy. null = la cadena entera lo tiene en NULL. */
  valorUm: number | null;
  /** De que lista sale. null si no hay valor, o si es el de la lista misma. */
  heredadoDe: { idListaPrecio: string; codigo: string } | null;
}

export interface FiltroRenglones {
  busqueda?: string | undefined;
  tipoPrecio?: TipoPrecio | undefined;
  /** true = solo las filas propias de la lista, sin las heredadas. */
  soloPropios?: boolean | undefined;
  /** Acota a estos productos. Lo usa la respuesta del alta masiva. */
  productos?: string[] | undefined;
  limite: number;
  desplazamiento: number;
}

/** Lo que el servicio necesita para decidir si un producto entra en la lista. */
export interface AtributosProducto {
  idProducto: string;
  codigo: string;
  activo: boolean;
  compra: boolean;
  venta: boolean;
}

export interface RenglonParaGuardar {
  idProducto: string;
  tipoPrecio: TipoPrecio;
  precio: number | null;
  cantidadUm: number | null;
}

function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

interface FilaRenglon {
  id_producto: string;
  codigo: string;
  descripcion: string;
  producto_activo: boolean;
  id_unidad_medida: string;
  unidad_codigo: string;
  unidad_descripcion: string;
  unidad_simbolo: string;
  tipo_precio: TipoPrecio;
  precio: string | null;
  cantidad_um: string | null;
  precio_resuelto: string | null;
  nivel: number;
  origen_id: string;
  origen_codigo: string;
  fecha_actualizacion: Date;
}

/**
 * La cadena de herencia y, de ella, la fila que gana para cada producto.
 *
 * `DISTINCT ON (id_producto) ... ORDER BY id_producto, nivel` es toda la
 * herencia de renglones: de todas las filas que la cadena tiene para un
 * producto se queda con la de la lista mas cercana, que es la propia si
 * existe.
 */
const CTE_RENGLONES = `
  WITH cadena AS (
    SELECT * FROM cadena_lista_precio($1)
  ),
  um AS (
    SELECT c.valor_um
      FROM cadena c
     WHERE c.valor_um IS NOT NULL
     ORDER BY c.nivel
     LIMIT 1
  ),
  renglones AS (
    SELECT DISTINCT ON (plp.id_producto)
           plp.id_producto,
           plp.tipo_precio::text AS tipo_precio,
           plp.cantidad_um,
           plp.precio,
           date_trunc('milliseconds', plp.fecha_actualizacion) AS fecha_actualizacion,
           c.nivel,
           c.id_lista_precio AS origen_id,
           c.codigo          AS origen_codigo
      FROM cadena c
      JOIN productos_listas_precios plp
        ON plp.id_lista_precio = c.id_lista_precio
     ORDER BY plp.id_producto, c.nivel
  )`;

const SELECT_RENGLON = `
         r.id_producto, r.tipo_precio, r.cantidad_um, r.precio,
         r.fecha_actualizacion, r.nivel, r.origen_id, r.origen_codigo,
         p.codigo, p.descripcion, p.activo AS producto_activo,
         u.id_unidad_medida,
         u.codigo      AS unidad_codigo,
         u.descripcion AS unidad_descripcion,
         u.simbolo     AS unidad_simbolo,
         CASE WHEN r.tipo_precio = 'estatico'
              THEN r.precio
              ELSE round(r.cantidad_um * (SELECT valor_um FROM um), 2)
         END AS precio_resuelto`;

const FROM_RENGLON = `
    FROM renglones r
    JOIN productos p       ON p.id_producto = r.id_producto
    JOIN unidades_medida u ON u.id_unidad_medida = p.id_unidad_medida`;

/** numeric llega como string del driver: se convierte explicitamente. */
function aNumero(v: string | null): number | null {
  return v === null ? null : Number(v);
}

function mapearRenglon(f: FilaRenglon): RenglonLista {
  return {
    idProducto: f.id_producto,
    codigo: f.codigo,
    descripcion: f.descripcion,
    productoActivo: f.producto_activo,
    unidadMedida: {
      idUnidad: f.id_unidad_medida,
      codigo: f.unidad_codigo,
      descripcion: f.unidad_descripcion,
      simbolo: f.unidad_simbolo,
    },
    tipoPrecio: f.tipo_precio,
    precio: aNumero(f.precio),
    cantidadUm: aNumero(f.cantidad_um),
    precioResuelto: aNumero(f.precio_resuelto),
    heredado: f.nivel > 0,
    listaOrigen: { idListaPrecio: f.origen_id, codigo: f.origen_codigo },
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const listasPreciosDetalleRepository = {
  /** El detalle RESUELTO de la lista: filas propias mas las heredadas. */
  async listar(
    idLista: string,
    filtro: FiltroRenglones,
  ): Promise<{ total: number; items: RenglonLista[] }> {
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<FilaRenglon & { total: string }>(
      `${CTE_RENGLONES}
       SELECT count(*) OVER () AS total,${SELECT_RENGLON}
       ${FROM_RENGLON}
        WHERE ($2::text IS NULL
               OR p.codigo ILIKE $2 ESCAPE '\\'
               OR p.descripcion ILIKE $2 ESCAPE '\\')
          AND ($3::text IS NULL OR r.tipo_precio = $3)
          /* IS NOT TRUE y no = false: el filtro ausente llega como null y no
             tiene que esconder las heredadas. */
          AND ($4::boolean IS NOT TRUE OR r.nivel = 0)
          AND ($5::uuid[] IS NULL OR r.id_producto = ANY($5))
        ORDER BY p.codigo
        LIMIT $6 OFFSET $7`,
      [
        idLista,
        patron,
        filtro.tipoPrecio ?? null,
        filtro.soloPropios ?? null,
        filtro.productos ?? null,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(mapearRenglon),
    };
  },

  /** Un renglon resuelto. Lo usa la respuesta del PUT y del alta masiva. */
  async obtenerRenglon(
    idLista: string,
    idProducto: string,
  ): Promise<RenglonLista | null> {
    const { rows } = await query<FilaRenglon>(
      `${CTE_RENGLONES}
       SELECT ${SELECT_RENGLON}
       ${FROM_RENGLON}
        WHERE r.id_producto = $2`,
      [idLista, idProducto],
    );
    const f = rows[0];
    return f ? mapearRenglon(f) : null;
  },

  /**
   * El valor de la unidad monetaria que la lista usa hoy, y de donde sale.
   *
   * La cadena se recorre de la lista hacia sus bases y gana el primer
   * `valor_um` no nulo. Si ninguna de la cadena lo tiene, no hay con que
   * resolver los renglones `unidad_monetaria`.
   */
  async resolverValorUm(idLista: string): Promise<ValorUmResuelto> {
    const { rows } = await query<{
      id_lista_precio: string;
      codigo: string;
      valor_um: string;
      nivel: number;
    }>(
      `SELECT c.id_lista_precio, c.codigo, c.valor_um, c.nivel
         FROM cadena_lista_precio($1) c
        WHERE c.valor_um IS NOT NULL
        ORDER BY c.nivel
        LIMIT 1`,
      [idLista],
    );

    const f = rows[0];
    if (!f) return { valorUm: null, heredadoDe: null };

    return {
      valorUm: Number(f.valor_um),
      heredadoDe:
        f.nivel === 0
          ? null
          : { idListaPrecio: f.id_lista_precio, codigo: f.codigo },
    };
  },

  /**
   * Renglones `unidad_monetaria` que resuelven su valor A TRAVES de esta
   * lista: los propios mas los de las hijas que no tienen `valor_um` propio.
   *
   * Es lo que hay que mirar antes de dejar en NULL el `valor_um` de una lista
   * que no hereda de nadie: esas filas se quedarian sin con que multiplicar.
   * La recursion se corta en la primera hija que tiene su propio valor —
   * desde ahi para abajo ya no dependen de esta.
   */
  async renglonesUmQueDependenDe(idLista: string): Promise<number> {
    const { rows } = await query<{ total: string }>(
      `WITH RECURSIVE dependientes AS (
         SELECT l.id_lista_precio
           FROM listas_precios l
          WHERE l.id_lista_precio = $1
         UNION ALL
         SELECT h.id_lista_precio
           FROM dependientes d
           JOIN listas_precios h ON h.id_lista_base = d.id_lista_precio
          WHERE h.valor_um IS NULL
       )
       SELECT count(*) AS total
         FROM productos_listas_precios plp
         JOIN dependientes d ON d.id_lista_precio = plp.id_lista_precio
        WHERE plp.tipo_precio = 'unidad_monetaria'`,
      [idLista],
    );
    return rows[0] ? Number(rows[0].total) : 0;
  },

  /**
   * Los atributos que deciden si un producto puede entrar en la lista, para
   * todos los productos de una vez.
   *
   * Devuelve solo los que existen: el servicio compara contra lo que pidio y
   * los que falten son inexistentes.
   */
  async atributosDeProductos(ids: string[]): Promise<AtributosProducto[]> {
    if (ids.length === 0) return [];

    const { rows } = await query<{
      id_producto: string;
      codigo: string;
      activo: boolean;
      compra: boolean;
      venta: boolean;
    }>(
      `SELECT p.id_producto, p.codigo, p.activo, p.compra, p.venta
         FROM productos p
        WHERE p.id_producto = ANY($1::uuid[])`,
      [ids],
    );

    return rows.map((f) => ({
      idProducto: f.id_producto,
      codigo: f.codigo,
      activo: f.activo,
      compra: f.compra,
      venta: f.venta,
    }));
  },

  /**
   * Alta o reemplazo de las filas PROPIAS de la lista.
   *
   * `ON CONFLICT DO UPDATE` y no un INSERT a secas porque la operacion que
   * pide la pantalla es la misma en los dos casos: "en esta lista este
   * producto vale esto". Si la fila venia heredada, la que se inserta la
   * sobreescribe; si ya era propia, se reemplaza.
   *
   * Las tres columnas se escriben juntas y no con `coalesce`: cambiar de tipo
   * de precio tiene que LIMPIAR la columna del otro tipo, o el CHECK
   * `plp_tipo_precio_chk` rechaza la fila — y hace bien, porque una fila con
   * las dos cargadas no tiene un precio definido.
   */
  async guardarRenglones(
    cliente: PoolClient,
    idLista: string,
    renglones: RenglonParaGuardar[],
  ): Promise<number> {
    if (renglones.length === 0) return 0;

    const { rowCount } = await cliente.query(
      `INSERT INTO productos_listas_precios
              (id_lista_precio, id_producto, tipo_precio, precio, cantidad_um)
       SELECT $1,
              entrada.id_producto,
              entrada.tipo_precio::tipo_precio_lista,
              entrada.precio,
              entrada.cantidad_um
         FROM unnest($2::uuid[], $3::text[], $4::numeric[], $5::numeric[])
                AS entrada(id_producto, tipo_precio, precio, cantidad_um)
       ON CONFLICT (id_producto, id_lista_precio) DO UPDATE
          SET tipo_precio = excluded.tipo_precio,
              precio      = excluded.precio,
              cantidad_um = excluded.cantidad_um`,
      [
        idLista,
        renglones.map((r) => r.idProducto),
        renglones.map((r) => r.tipoPrecio),
        renglones.map((r) => r.precio),
        renglones.map((r) => r.cantidadUm),
      ],
    );
    return rowCount ?? 0;
  },

  /**
   * Borra la fila PROPIA. Devuelve false si la lista no tenia fila propia
   * para ese producto.
   *
   * Despues de esto el producto no desaparece de la grilla si la base tiene
   * fila para el: vuelve a heredarla. Eso es lo que la pantalla ofrece como
   * "volver a heredar", y por eso el resultado distingue los dos casos.
   */
  async borrarRenglon(idLista: string, idProducto: string): Promise<boolean> {
    const { rowCount } = await query(
      `DELETE FROM productos_listas_precios
         WHERE id_lista_precio = $1 AND id_producto = $2`,
      [idLista, idProducto],
    );
    return (rowCount ?? 0) > 0;
  },
};
