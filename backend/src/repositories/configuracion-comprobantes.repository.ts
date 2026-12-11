/**
 * Capa de datos de la configuracion de comprobantes.
 *
 * Dos catalogos que la usuaria administra desde la seccion Configuracion:
 *
 *   * `tipos_comprobantes`  — una fila por valor del enum `tipo_comprobante`:
 *     que propone el alta para ese tipo y como se comporta.
 *   * `series_comprobantes` — una fila por (tipo, letra, punto de venta) con
 *     el proximo numero a asignar.
 *
 * Sin alcance por partner: es configuracion del sistema, no datos de un
 * cliente. El permiso `comprobantes` es el que la gobierna, igual que
 * `usuarios` gobierna roles.
 */
import { query } from '../config/db.js';

export interface TipoComprobante {
  tipo: string;
  descripcion: string;
  orden: number;
  activo: boolean;
  letraPorOmision: string | null;
  letraFija: boolean;
  puntoVentaPorOmision: string | null;
  porcentajeIvaPorOmision: number | null;
  plazoVencimientoDias: number | null;
  loNumeraElSistema: boolean;
  /** `suma` | `resta` | `neutro`: que le hace al saldo del partner. */
  signo: string;
  fechaActualizacion: string;
}

export interface SerieComprobante {
  idSerie: string;
  tipo: string;
  /**
   * Texto del tipo, de `tipos_comprobantes.descripcion`.
   *
   * La serie se identifica por `(tipo, letra, puntoVenta)`, que son codigos;
   * sin esto la pantalla de Series solo puede mostrar "PPTO" y necesitaria un
   * mapa de nombres propio, que es justo lo que se desincroniza en cuanto
   * alguien renombra un tipo.
   */
  tipoDescripcion: string;
  letra: string;
  puntoVenta: string;
  /** Numero que se va a asignar en la proxima alta de esta serie. */
  proximoNumero: number;
  activa: boolean;
  /** El mayor numero emitido, o null si la serie todavia no tiene ninguno. */
  ultimoNumero: string | null;
  cantidadComprobantes: number;
  fechaCreacion: string;
  fechaActualizacion: string;
}

interface FilaTipo {
  tipo: string;
  descripcion: string;
  orden: number;
  activo: boolean;
  letra_por_omision: string | null;
  letra_fija: boolean;
  punto_venta_por_omision: string | null;
  porcentaje_iva_por_omision: string | null;
  plazo_vencimiento_dias: number | null;
  lo_numera_el_sistema: boolean;
  signo: string;
  fecha_actualizacion: Date;
}

interface FilaSerie {
  id_serie_comprobante: string;
  tipo: string;
  tipo_descripcion: string | null;
  letra: string;
  punto_venta: string;
  proximo_numero: string;
  activa: boolean;
  ultimo_numero: string | null;
  cantidad_comprobantes: string;
  fecha_creacion: Date;
  fecha_actualizacion: Date;
}

const SELECT_TIPO = `
              t.tipo::text  AS tipo,
              t.descripcion,
              t.orden,
              t.activo,
              t.letra_por_omision::text AS letra_por_omision,
              t.letra_fija,
              t.punto_venta_por_omision,
              t.porcentaje_iva_por_omision,
              t.plazo_vencimiento_dias,
              t.lo_numera_el_sistema,
              t.signo::text AS signo,
              date_trunc('milliseconds', t.fecha_actualizacion) AS fecha_actualizacion`;

/*
 * `ultimo_numero` y `cantidad_comprobantes` salen de `comprobantes`, no de la
 * serie: son hechos sobre lo emitido y la serie solo guarda el proximo. El
 * panel los muestra sin tener que pedir el listado completo.
 *
 * Las dos subconsultas salen del indice `comprobantes_numeracion_uq`, cuyas
 * tres primeras columnas son justamente la serie.
 */
const SELECT_SERIE = `
              s.id_serie_comprobante,
              s.tipo::text  AS tipo,
              tc.descripcion AS tipo_descripcion,
              s.letra::text AS letra,
              s.punto_venta,
              s.proximo_numero,
              s.activa,
              (SELECT max(c.numero) FROM comprobantes c
                WHERE c.tipo = s.tipo AND c.letra = s.letra
                  AND c.punto_venta = s.punto_venta)   AS ultimo_numero,
              (SELECT count(*) FROM comprobantes c
                WHERE c.tipo = s.tipo AND c.letra = s.letra
                  AND c.punto_venta = s.punto_venta)   AS cantidad_comprobantes,
              s.fecha_creacion,
              date_trunc('milliseconds', s.fecha_actualizacion) AS fecha_actualizacion`;

function mapearTipo(f: FilaTipo): TipoComprobante {
  return {
    tipo: f.tipo,
    descripcion: f.descripcion,
    orden: Number(f.orden),
    activo: f.activo,
    letraPorOmision: f.letra_por_omision,
    letraFija: f.letra_fija,
    puntoVentaPorOmision: f.punto_venta_por_omision,
    porcentajeIvaPorOmision:
      f.porcentaje_iva_por_omision === null ? null : Number(f.porcentaje_iva_por_omision),
    plazoVencimientoDias:
      f.plazo_vencimiento_dias === null ? null : Number(f.plazo_vencimiento_dias),
    loNumeraElSistema: f.lo_numera_el_sistema,
    signo: f.signo,
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

function mapearSerie(f: FilaSerie): SerieComprobante {
  return {
    idSerie: f.id_serie_comprobante,
    tipo: f.tipo,
    tipoDescripcion: f.tipo_descripcion ?? f.tipo,
    letra: f.letra,
    puntoVenta: f.punto_venta,
    proximoNumero: Number(f.proximo_numero),
    activa: f.activa,
    ultimoNumero: f.ultimo_numero,
    cantidadComprobantes: Number(f.cantidad_comprobantes),
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const configuracionComprobantesRepository = {
  /** Las nueve filas, en el orden que define la configuracion. */
  async listarTipos(): Promise<TipoComprobante[]> {
    const { rows } = await query<FilaTipo>(
      `SELECT ${SELECT_TIPO} FROM tipos_comprobantes t ORDER BY t.orden, t.tipo`,
    );
    return rows.map(mapearTipo);
  },

  async obtenerTipo(tipo: string): Promise<TipoComprobante | null> {
    const { rows } = await query<FilaTipo>(
      `SELECT ${SELECT_TIPO} FROM tipos_comprobantes t WHERE t.tipo::text = $1`,
      [tipo],
    );
    const f = rows[0];
    return f ? mapearTipo(f) : null;
  },

  /**
   * Devuelve false si el testigo de concurrencia no coincide.
   *
   * `letra_fija` y `letra_por_omision` se escriben juntas porque el CHECK
   * `tc_letra_fija_chk` las relaciona: apagar la letra sin apagar la bandera
   * dejaria una configuracion que no significa nada.
   */
  async actualizarTipo(
    tipo: string,
    cambios: {
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      letraPorOmision?: string | null | undefined;
      letraFija?: boolean | undefined;
      puntoVentaPorOmision?: string | null | undefined;
      porcentajeIvaPorOmision?: number | null | undefined;
      plazoVencimientoDias?: number | null | undefined;
      loNumeraElSistema?: boolean | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const tocaLetra = cambios.letraPorOmision !== undefined;
    const tocaPuntoVenta = cambios.puntoVentaPorOmision !== undefined;
    const tocaIva = cambios.porcentajeIvaPorOmision !== undefined;
    const tocaPlazo = cambios.plazoVencimientoDias !== undefined;

    const { rowCount } = await query(
      `UPDATE tipos_comprobantes
          SET descripcion          = coalesce($12, descripcion),
              activo               = coalesce($2, activo),
              letra_por_omision    = CASE WHEN $3::boolean
                                          THEN $4::letra_comprobante
                                          ELSE letra_por_omision END,
              letra_fija           = coalesce($5, letra_fija),
              punto_venta_por_omision = CASE WHEN $6::boolean
                                             THEN lpad($7::text, 5, '0')
                                             ELSE punto_venta_por_omision END,
              porcentaje_iva_por_omision = CASE WHEN $8::boolean
                                                THEN $9::numeric
                                                ELSE porcentaje_iva_por_omision END,
              plazo_vencimiento_dias = CASE WHEN $13::boolean
                                            THEN $14::integer
                                            ELSE plazo_vencimiento_dias END,
              lo_numera_el_sistema = coalesce($10, lo_numera_el_sistema)
        WHERE tipo::text = $1
          AND ($11::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $11::timestamptz))`,
      [
        tipo,
        cambios.activo ?? null,
        tocaLetra,
        tocaLetra ? cambios.letraPorOmision : null,
        cambios.letraFija ?? null,
        tocaPuntoVenta,
        tocaPuntoVenta ? cambios.puntoVentaPorOmision : null,
        tocaIva,
        tocaIva ? cambios.porcentajeIvaPorOmision : null,
        cambios.loNumeraElSistema ?? null,
        cambios.fechaActualizacionEsperada ?? null,
        cambios.descripcion ?? null,
        tocaPlazo,
        tocaPlazo ? cambios.plazoVencimientoDias : null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },

  async listarSeries(): Promise<SerieComprobante[]> {
    const { rows } = await query<FilaSerie>(
      `SELECT ${SELECT_SERIE}
         FROM series_comprobantes s
         LEFT JOIN tipos_comprobantes tc ON tc.tipo = s.tipo
        ORDER BY s.tipo, s.letra, s.punto_venta`,
    );
    return rows.map(mapearSerie);
  },

  async obtenerSerie(idSerie: string): Promise<SerieComprobante | null> {
    const { rows } = await query<FilaSerie>(
      `SELECT ${SELECT_SERIE} FROM series_comprobantes s
         LEFT JOIN tipos_comprobantes tc ON tc.tipo = s.tipo
        WHERE s.id_serie_comprobante = $1`,
      [idSerie],
    );
    const f = rows[0];
    return f ? mapearSerie(f) : null;
  },

  /**
   * El mayor numero ya emitido en una serie, como entero.
   *
   * Es contra esto que se valida un `proximoNumero` nuevo: fijarlo en un
   * numero ya emitido no es un dato mal formado sino un conflicto con lo que
   * ya salio, y el servicio lo responde con 409.
   */
  async maxNumeroEmitido(serie: {
    tipo: string;
    letra: string;
    puntoVenta: string;
  }): Promise<number | null> {
    const { rows } = await query<{ maximo: string | null }>(
      `SELECT max(numero::bigint) AS maximo
         FROM comprobantes
        WHERE tipo = $1::tipo_comprobante
          AND letra = $2::letra_comprobante
          AND punto_venta = $3`,
      [serie.tipo, serie.letra, serie.puntoVenta],
    );
    const m = rows[0]?.maximo;
    return m === null || m === undefined ? null : Number(m);
  },

  /** Devuelve false si el testigo de concurrencia no coincide. */
  async actualizarSerie(
    idSerie: string,
    cambios: {
      proximoNumero?: number | undefined;
      activa?: boolean | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE series_comprobantes
          SET proximo_numero = coalesce($2::bigint, proximo_numero),
              activa         = coalesce($3::boolean, activa)
        WHERE id_serie_comprobante = $1
          AND ($4::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $4::timestamptz))`,
      [
        idSerie,
        cambios.proximoNumero ?? null,
        cambios.activa ?? null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },
};
