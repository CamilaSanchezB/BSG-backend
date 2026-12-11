/**
 * Capa de datos de comprobantes.
 *
 * Mismo criterio que tickets, partners y archivos: el filtro de alcance va
 * DENTRO del SQL (ISO 27001 A.8.3). Un `usuario_cliente` ve los comprobantes
 * de su organizacion y nada mas, y pedir el uuid de otro devuelve null para
 * que el servicio responda 404 y no confirme que ese uuid existe.
 *
 * Dos cosas que se resuelven aqui y no en el servicio, a proposito:
 *
 *   * Los totales de la cabecera se suman en SQL, con `numeric`, no en
 *     JavaScript. La cuenta es la misma que la columna generada
 *     `detalle_comprobantes.total_iva` —redondeo de dos decimales renglon
 *     por renglon y recien despues la suma—, asi que la cabecera y el detalle
 *     no pueden discrepar por un centesimo de coma flotante.
 *   * La etiqueta se arma en SQL, con `lpad`, y la expresion esta compartida
 *     con el explorador de archivos (`sqlEtiquetaComprobante`). Es el formato
 *     canonico que `GET /archivos` ya devolvia; tenerlo escrito dos veces es
 *     como se termina con dos formatos distintos en dos pantallas.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

/**
 * La serie `(tipo, letra, punto de venta)` llego a 99999999.
 *
 * Vive aca y no en `utils/errors` porque ningun repositorio conoce los
 * errores HTTP: el servicio la traduce al codigo que corresponde. Es un caso
 * remoto, pero sin este error el INSERT reventaria contra el CHECK de la
 * columna y el cliente veria un 500 sin explicacion.
 */
export class NumeracionAgotadaError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'NumeracionAgotadaError';
  }
}

/**
 * Expresion SQL de la etiqueta: `FC A 00001-00000042`.
 *
 * `lpad` y no el valor crudo porque la columna admite de 1 a 8 digitos: una
 * fila cargada a mano con "42" tiene que mostrarse igual que una cargada por
 * la API, que normaliza al entrar.
 *
 * `alias` es siempre una constante del codigo, nunca entrada del usuario.
 */
export function sqlEtiquetaComprobante(alias: string): string {
  return (
    `${alias}.tipo::text || ' ' || ${alias}.letra::text || ' ' || ` +
    `lpad(${alias}.punto_venta, 5, '0') || '-' || lpad(${alias}.numero, 8, '0')`
  );
}

/** La misma etiqueta, para los mensajes que se arman antes de tocar la base. */
export function etiquetaComprobante(c: {
  tipo: string;
  letra: string;
  puntoVenta: string;
  numero: string;
}): string {
  return `${c.tipo} ${c.letra} ${c.puntoVenta.padStart(5, '0')}-${c.numero.padStart(8, '0')}`;
}

/**
 * Rotulo de una serie: `PPTO X 00000`. La etiqueta de un comprobante sin su
 * numero, que es lo que una serie es.
 *
 * ESTE FORMATO ES CARGA PORTANTE, no decoracion de un mensaje de error.
 *
 * La API no devuelve un campo con el rotulo de la serie —el panel lo arma con
 * los tres codigos, que si vienen—, pero este texto si sale del servidor
 * dentro de dos mensajes de 409 que el panel muestra tal cual: el de fijar un
 * `proximo_numero` ya emitido y el de una serie desactivada. La celda "Serie"
 * del panel esta construida para CONTENER esta subcadena exacta (muestra
 * "Presupuesto · PPTO X 00000") justamente para que una persona pueda cruzar
 * el cartel de error con la fila de la tabla.
 *
 * Si alguien "mejora" estos mensajes para que digan el nombre del tipo en vez
 * del codigo, nada falla y nada avisa: simplemente el error y la fila dejan de
 * poder cruzarse. Por eso el formato vive en una sola funcion y con este
 * comentario, y no suelto en tres template strings como estaba.
 */
export function etiquetaSerie(s: {
  tipo: string;
  letra: string;
  puntoVenta: string;
}): string {
  return `${s.tipo} ${s.letra} ${s.puntoVenta.padStart(5, '0')}`;
}

export interface PartnerDeComprobante {
  /** El mismo uuid que `GET /partners` devuelve como `idCliente`. */
  idPartner: string;
  nombre: string;
  codigo: string;
}

export interface ArchivoDeComprobante {
  idArchivo: string;
  nombre: string;
  mimeType: string | null;
  tamanoBytes: number | null;
}

export interface ListaPrecioDeComprobante {
  idListaPrecio: string;
  codigo: string;
  descripcion: string;
}

export interface CuentaDeComprobante {
  idCuenta: string;
  nombre: string;
  esPersonal: boolean;
}

export interface CajaDeComprobante {
  idCaja: string;
  nombre: string;
  tipo: 'bancarizada' | 'efectivo' | 'usd';
  moneda: 'ARS' | 'USD';
}

export interface Comprobante {
  idComprobante: string;
  tipo: string;
  /** Texto del tipo, de `tipos_comprobantes.descripcion`. */
  tipoDescripcion: string;
  letra: string;
  moneda: 'ARS' | 'USD';
  /** Cadena: los ceros de adelante son parte del numero impreso. */
  puntoVenta: string;
  numero: string;
  etiqueta: string;
  partner: PartnerDeComprobante;
  fechaEmision: string;
  fechaVencimiento: string | null;
  estado: string;
  totalSinIva: number;
  totalIva: number;
  porcentajeDto: number;
  /** Columna generada: `total_sin_iva + total_iva`. */
  total: number;
  /** Una cabecera sin renglones es un error de carga; se ve desde el listado. */
  cantidadRenglones: number;
  listaPrecio: ListaPrecioDeComprobante | null;
  cuenta: CuentaDeComprobante | null;
  caja: CajaDeComprobante | null;
  archivo: ArchivoDeComprobante | null;
  fechaCreacion: string;
  fechaActualizacion: string;
}

export interface RenglonComprobante {
  idDetalleComprobante: string;
  producto: {
    idProducto: string;
    codigo: string;
    descripcion: string;
    /** `unidades_medida.simbolo`, para leer "4 h" y no "4". */
    simboloUnidad: string;
  };
  cantidad: number;
  /** Importe del renglon ENTERO antes del descuento de linea. */
  importeLista: number;
  /** Descuento de linea, 0-100. Baja el importe. */
  porcentajeDto: number;
  /** Columna generada: `round(importe_lista * (100 - porcentaje_dto) / 100, 2)`. */
  neto: number;
  porcentajeIva: number;
  /**
   * IVA del renglon sobre su neto, columna generada.
   *
   * **Informativo, y la diferencia puede ser grande.** El IVA que vale es el
   * de la cabecera. Sumar estos no lo reproduce, por dos motivos:
   *
   *   * redondeo, incluso sin descuento de cabecera, porque
   *     `round(a + b) != round(a) + round(b)`;
   *   * y sobre todo porque este IVA se calcula ANTES del descuento de
   *     cabecera —es una generada y la base solo conoce su propia fila—, asi
   *     que con descuento la diferencia es proporcional a el, no de un
   *     centavo: con 10 % de cabecera, 297.50 de suma de renglones contra
   *     267.75 de cabecera.
   *
   * Ver `crear` para el calculo que vale.
   */
  totalIva: number;
}

export interface ComprobanteDetalle extends Comprobante {
  renglones: RenglonComprobante[];
}

export interface FiltroComprobantes {
  /** Vacio = usuario interno, sin restriccion de alcance. */
  partnersHabilitados: string[];
  busqueda?: string | undefined;
  tipo?: string | undefined;
  letra?: string | undefined;
  moneda?: 'ARS' | 'USD' | undefined;
  estado?: string | undefined;
  puntoVenta?: string | undefined;
  idPartner?: string | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  conArchivo?: boolean | undefined;
  limite: number;
  desplazamiento: number;
}

export interface RenglonParaInsertar {
  idProducto: string;
  cantidad: number;
  /** Importe del renglon entero antes del descuento de linea. */
  importeLista: number;
  /** Descuento de linea, 0-100. */
  porcentajeDto: number;
  porcentajeIva: number;
}

function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

interface FilaComprobante {
  id_comprobante: string;
  tipo: string;
  tipo_descripcion: string;
  letra: string;
  moneda: 'ARS' | 'USD';
  punto_venta: string;
  numero: string;
  etiqueta: string;
  id_partner: string;
  razon_social: string;
  partner_codigo: string;
  fecha_emision: string;
  fecha_vencimiento: string | null;
  estado: string;
  total_sin_iva: string;
  total_iva: string;
  porcentaje_dto: string;
  total: string;
  cantidad_renglones: string;
  id_lista_precio: string | null;
  lista_codigo: string | null;
  lista_descripcion: string | null;
  id_cuenta: string | null;
  cuenta_nombre: string | null;
  cuenta_es_personal: boolean | null;
  id_caja: string | null;
  caja_nombre: string | null;
  caja_tipo: 'bancarizada' | 'efectivo' | 'usd' | null;
  caja_moneda: 'ARS' | 'USD' | null;
  id_archivo: string | null;
  archivo_nombre: string | null;
  archivo_mime_type: string | null;
  archivo_tamano_bytes: string | null;
  fecha_creacion: Date;
  fecha_actualizacion: Date;
}

/*
 * `fecha_emision` sale como texto y no como `date`.
 *
 * El driver convierte un `date` a un `Date` de JavaScript a medianoche LOCAL
 * del proceso: serializado despues a ISO, un comprobante del 5 puede salir
 * como el 4 segun la zona del servidor. El panel lo quiere como AAAA-MM-DD,
 * que es exactamente lo que guarda la columna.
 */
const SELECT_COMPROBANTE = `
              c.id_comprobante,
              c.tipo::text  AS tipo,
              /* El codigo decide el aspecto porque es estable; la descripcion
                 decide el texto porque se mantiene en la configuracion. Mismo
                 criterio que estadoDescripcion en tickets.
                 LEFT JOIN y coalesce: si a un tipo le faltara su fila de
                 configuracion, el comprobante tiene que seguir apareciendo
                 mostrando el codigo, no desaparecer del listado. */
              coalesce(tc.descripcion, c.tipo::text) AS tipo_descripcion,
              c.letra::text AS letra,
              c.moneda,
              c.punto_venta,
              c.numero,
              ${sqlEtiquetaComprobante('c')} AS etiqueta,
              p.id_partner,
              p.razon_social,
              p.codigo AS partner_codigo,
              to_char(c.fecha_emision, 'YYYY-MM-DD') AS fecha_emision,
              to_char(c.fecha_vencimiento, 'YYYY-MM-DD') AS fecha_vencimiento,
              c.estado,
              c.total_sin_iva, c.total_iva, c.porcentaje_dto, c.total,
              (SELECT count(*) FROM detalle_comprobantes dc
                WHERE dc.id_comprobante = c.id_comprobante) AS cantidad_renglones,
              lp.id_lista_precio,
              lp.codigo     AS lista_codigo,
              lp.descripcion AS lista_descripcion,
              cu.id_cuenta,
              cu.nombre     AS cuenta_nombre,
              cu.es_personal AS cuenta_es_personal,
              ca.id_caja,
              ca.nombre     AS caja_nombre,
              ca.tipo       AS caja_tipo,
              ca.moneda     AS caja_moneda,
              a.id_archivo,
              a.nombre      AS archivo_nombre,
              a.mime_type   AS archivo_mime_type,
              a.tamano_bytes AS archivo_tamano_bytes,
              c.fecha_creacion,
              date_trunc('milliseconds', c.fecha_actualizacion) AS fecha_actualizacion`;

const FROM_COMPROBANTE = `
         FROM comprobantes c
         JOIN partners p        ON p.id_partner = c.id_partner
         LEFT JOIN listas_precios lp ON lp.id_lista_precio = c.id_lista_precio
         LEFT JOIN cuentas cu   ON cu.id_cuenta = c.id_cuenta
         LEFT JOIN cajas ca     ON ca.id_caja = c.id_caja
         LEFT JOIN archivos a   ON a.id_archivo = c.id_archivo
         LEFT JOIN tipos_comprobantes tc ON tc.tipo = c.tipo`;

function mapear(f: FilaComprobante): Comprobante {
  return {
    idComprobante: f.id_comprobante,
    tipo: f.tipo,
    tipoDescripcion: f.tipo_descripcion,
    letra: f.letra,
    moneda: f.moneda,
    puntoVenta: f.punto_venta,
    numero: f.numero,
    etiqueta: f.etiqueta,
    partner: {
      idPartner: f.id_partner,
      nombre: f.razon_social,
      codigo: f.partner_codigo,
    },
    fechaEmision: f.fecha_emision,
    fechaVencimiento: f.fecha_vencimiento,
    estado: f.estado,
    /* numeric llega como string del driver: se convierte explicitamente, igual
       que `valorUm` en listas de precios. */
    totalSinIva: Number(f.total_sin_iva),
    totalIva: Number(f.total_iva),
    porcentajeDto: Number(f.porcentaje_dto),
    total: Number(f.total),
    cantidadRenglones: Number(f.cantidad_renglones),
    listaPrecio:
      f.id_lista_precio && f.lista_codigo && f.lista_descripcion
        ? {
            idListaPrecio: f.id_lista_precio,
            codigo: f.lista_codigo,
            descripcion: f.lista_descripcion,
          }
        : null,
    cuenta:
      f.id_cuenta && f.cuenta_nombre
        ? {
            idCuenta: f.id_cuenta,
            nombre: f.cuenta_nombre,
            esPersonal: Boolean(f.cuenta_es_personal),
          }
        : null,
    caja:
      f.id_caja && f.caja_nombre && f.caja_tipo && f.caja_moneda
        ? {
            idCaja: f.id_caja,
            nombre: f.caja_nombre,
            tipo: f.caja_tipo,
            moneda: f.caja_moneda,
          }
        : null,
    archivo:
      f.id_archivo && f.archivo_nombre
        ? {
            idArchivo: f.id_archivo,
            nombre: f.archivo_nombre,
            mimeType: f.archivo_mime_type,
            tamanoBytes:
              f.archivo_tamano_bytes === null ? null : Number(f.archivo_tamano_bytes),
          }
        : null,
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const comprobantesRepository = {
  /**
   * Listado paginado.
   *
   * El orden es `fecha_emision DESC, fecha_creacion DESC, id_comprobante
   * DESC`. Los dos primeros los pidio el panel; el tercero hace falta porque
   * `fecha_creacion` toma su valor de `now()`, que es el instante de la
   * TRANSACCION: dos comprobantes cargados en el mismo lote comparten
   * `fecha_creacion` al microsegundo y sin un desempate final la paginacion
   * puede repetir o saltear filas.
   */
  async listar(filtro: FiltroComprobantes): Promise<{ total: number; items: Comprobante[] }> {
    const alcance = filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null;
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<FilaComprobante & { total_filas: string }>(
      `SELECT count(*) OVER () AS total_filas,${SELECT_COMPROBANTE}
       ${FROM_COMPROBANTE}
        WHERE ($1::uuid[] IS NULL OR c.id_partner = ANY($1::uuid[]))
          AND ($2::text IS NULL
               OR c.numero      ILIKE $2 ESCAPE '\\'
               OR p.razon_social ILIKE $2 ESCAPE '\\')
          AND ($3::text IS NULL OR c.tipo::text  = $3)
          AND ($4::text IS NULL OR c.letra::text = $4)
          AND ($5::uuid IS NULL OR c.id_partner = $5::uuid)
          AND ($6::date IS NULL OR c.fecha_emision >= $6::date)
          AND ($7::date IS NULL OR c.fecha_emision <= $7::date)
          AND ($8::boolean IS NULL OR (c.id_archivo IS NOT NULL) = $8::boolean)
          AND ($9::text IS NULL OR c.punto_venta = $9)
          AND ($10::text IS NULL OR c.moneda = $10)
          AND ($11::text IS NULL OR c.estado = $11)
        ORDER BY c.fecha_emision DESC, c.fecha_creacion DESC, c.id_comprobante DESC
        LIMIT $12 OFFSET $13`,
      [
        alcance,
        patron,
        filtro.tipo ?? null,
        filtro.letra ?? null,
        filtro.idPartner ?? null,
        filtro.desde ?? null,
        filtro.hasta ?? null,
        filtro.conArchivo ?? null,
        filtro.puntoVenta ?? null,
        filtro.moneda ?? null,
        filtro.estado ?? null,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total_filas) : 0,
      items: rows.map(mapear),
    };
  },

  /** Devuelve null tanto si no existe como si esta fuera del alcance. */
  async obtenerPorId(
    idComprobante: string,
    partnersHabilitados: string[],
  ): Promise<Comprobante | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rows } = await query<FilaComprobante>(
      `SELECT ${SELECT_COMPROBANTE}
       ${FROM_COMPROBANTE}
        WHERE c.id_comprobante = $1
          AND ($2::uuid[] IS NULL OR c.id_partner = ANY($2::uuid[]))`,
      [idComprobante, alcance],
    );

    const f = rows[0];
    return f ? mapear(f) : null;
  },

  /**
   * Renglones de un comprobante.
   *
   * `ORDER BY id_detalle_comprobante`: `detalle_comprobantes` no tiene columna
   * de orden, asi que esto es lo unico determinista que hay. NO es el orden de
   * carga —el id es un uuid aleatorio—, pero dos lecturas de la misma factura
   * los muestran siempre igual. El orden de carga necesitaria una columna
   * nueva; esta anotado como pendiente en el contrato.
   *
   * El alcance se valida antes, al leer la cabecera: aqui ya se sabe que el
   * comprobante es visible para quien pregunta.
   */
  async renglones(idComprobante: string): Promise<RenglonComprobante[]> {
    const { rows } = await query<{
      id_detalle_comprobante: string;
      id_producto: string;
      codigo: string;
      descripcion: string;
      simbolo: string;
      cantidad: string;
      importe_lista: string;
      porcentaje_dto: string;
      neto: string;
      porcentaje_iva: string;
      total_iva: string;
    }>(
      `SELECT dc.id_detalle_comprobante,
              pr.id_producto, pr.codigo, pr.descripcion,
              um.simbolo,
              dc.cantidad, dc.importe_lista, dc.porcentaje_dto, dc.neto,
              dc.porcentaje_iva, dc.total_iva
         FROM detalle_comprobantes dc
         JOIN productos pr       ON pr.id_producto = dc.id_producto
         JOIN unidades_medida um ON um.id_unidad_medida = pr.id_unidad_medida
        WHERE dc.id_comprobante = $1
        ORDER BY dc.id_detalle_comprobante`,
      [idComprobante],
    );

    return rows.map((f) => ({
      idDetalleComprobante: f.id_detalle_comprobante,
      producto: {
        idProducto: f.id_producto,
        codigo: f.codigo,
        descripcion: f.descripcion,
        simboloUnidad: f.simbolo,
      },
      cantidad: Number(f.cantidad),
      importeLista: Number(f.importe_lista),
      porcentajeDto: Number(f.porcentaje_dto),
      neto: Number(f.neto),
      porcentajeIva: Number(f.porcentaje_iva),
      totalIva: Number(f.total_iva),
    }));
  },

  /** `comprobantes_numeracion_uq` es sobre (tipo, letra, punto_venta, numero). */
  async numeracionTomada(clave: {
    tipo: string;
    letra: string;
    puntoVenta: string;
    numero: string;
  }): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM comprobantes
        WHERE tipo  = $1::tipo_comprobante
          AND letra = $2::letra_comprobante
          AND punto_venta = $3
          AND numero      = $4`,
      [clave.tipo, clave.letra, clave.puntoVenta, clave.numero],
    );
    return (rowCount ?? 0) > 0;
  },

  /**
   * El partner existe Y esta dentro del alcance de quien pregunta.
   *
   * Las dos condiciones en la misma consulta y una sola respuesta para las
   * dos: distinguirlas le diria a un usuario de cliente que cierto uuid
   * existe en otra organizacion.
   */
  async partnerUtilizable(idPartner: string, partnersHabilitados: string[]): Promise<boolean> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rowCount } = await query(
      `SELECT 1 FROM partners
        WHERE id_partner = $1
          AND ($2::uuid[] IS NULL OR id_partner = ANY($2::uuid[]))`,
      [idPartner, alcance],
    );
    return (rowCount ?? 0) > 0;
  },

  /** De los ids pedidos, los que existen. El servicio deduce los que faltan. */
  async productosExistentes(idProductos: readonly string[]): Promise<Set<string>> {
    if (idProductos.length === 0) return new Set();

    const { rows } = await query<{ id_producto: string }>(
      `SELECT id_producto FROM productos WHERE id_producto = ANY($1::uuid[])`,
      [[...new Set(idProductos)]],
    );
    return new Set(rows.map((f) => f.id_producto));
  },

  /**
   * Estado de un archivo que se quiere vincular.
   *
   * `comprobantes.id_archivo` NO es unico en la base (el indice
   * `comprobantes_archivo_idx` es comun), asi que que un PDF cuelgue de dos
   * comprobantes es algo que hay que impedir aqui: el esquema no lo impide.
   */
  async estadoArchivo(
    idArchivo: string,
  ): Promise<{ existe: boolean; idComprobanteVinculado: string | null }> {
    const { rows } = await query<{ id_comprobante: string | null }>(
      `SELECT (SELECT c.id_comprobante FROM comprobantes c
                WHERE c.id_archivo = a.id_archivo
                LIMIT 1) AS id_comprobante
         FROM archivos a
        WHERE a.id_archivo = $1`,
      [idArchivo],
    );

    const f = rows[0];
    if (!f) return { existe: false, idComprobanteVinculado: null };
    return { existe: true, idComprobanteVinculado: f.id_comprobante };
  },

  /**
   * Siguiente numero de una serie `(tipo, letra, punto de venta)`.
   *
   * Tiene que llamarse DENTRO de la transaccion del alta, y el numero que
   * devuelve sirve solo para el INSERT que viene inmediatamente despues.
   *
   * La fuente de verdad es `series_comprobantes.proximo_numero` (migracion
   * 007), no `max(numero) + 1`. El motivo es que la usuaria pidio poder fijar
   * desde donde arranca una serie —"mis facturas C arrancan en 1500 porque
   * vengo de otro sistema"—, y con `max + 1` eso es inexpresable en una serie
   * vacia: no hay maximo del que partir.
   *
   * **Por que ya no hace falta un lock de aviso.** Antes si: el calculo era
   * `max(numero) + 1` y el peligro era el fantasma —dos transacciones leyendo
   * el mismo maximo porque la fila que la otra acababa de insertar no estaba
   * en su barrido—, y un lock de filas existentes no cubre una fila que
   * todavia no existe. Con la serie materializada hay una fila concreta que
   * bloquear: el `UPDATE ... RETURNING` de abajo toma el lock de esa fila y
   * PostgreSQL re-evalua el valor despues de obtenerlo, asi que dos altas
   * simultaneas incrementan una despues de la otra. Verificado con 25 altas
   * concurrentes de la misma serie.
   *
   * Y como el UPDATE se deshace con el ROLLBACK, un alta que falla no consume
   * el numero: la serie no deja huecos. Misma propiedad que antes.
   */
  async siguienteNumero(
    cliente: PoolClient,
    serie: { tipo: string; letra: string; puntoVenta: string },
  ): Promise<string> {
    /* La serie se crea sola en su primer alta: nadie tiene que "abrirla"
       antes de facturar. `ON CONFLICT DO NOTHING` cubre la carrera de dos
       altas que estrenan la misma serie a la vez. */
    await cliente.query(
      `INSERT INTO series_comprobantes (tipo, letra, punto_venta)
       VALUES ($1::tipo_comprobante, $2::letra_comprobante, lpad($3::text, 5, '0'))
       ON CONFLICT (tipo, letra, punto_venta) DO NOTHING`,
      [serie.tipo, serie.letra, serie.puntoVenta],
    );

    /* El `proximo_numero <= 99999999` es lo que distingue "asignado" de
       "serie agotada": si no entra, no devuelve fila. Sin el, el UPDATE
       pasaria el tope del CHECK y saldria un error de base crudo. */
    const { rows } = await cliente.query<{ asignado: string; activa: boolean }>(
      `UPDATE series_comprobantes
          SET proximo_numero = proximo_numero + 1
        WHERE tipo  = $1::tipo_comprobante
          AND letra = $2::letra_comprobante
          AND punto_venta = lpad($3::text, 5, '0')
          AND activa
          AND proximo_numero <= 99999999
        RETURNING proximo_numero - 1 AS asignado, activa`,
      [serie.tipo, serie.letra, serie.puntoVenta],
    );

    const f = rows[0];
    if (!f) {
      /* Sin fila: o la serie esta agotada, o esta desactivada. Se distingue
         para que el mensaje sirva. */
      const { rows: estado } = await cliente.query<{
        activa: boolean;
        proximo_numero: string;
      }>(
        `SELECT activa, proximo_numero FROM series_comprobantes
          WHERE tipo = $1::tipo_comprobante AND letra = $2::letra_comprobante
            AND punto_venta = lpad($3::text, 5, '0')`,
        [serie.tipo, serie.letra, serie.puntoVenta],
      );
      const rotulo = etiquetaSerie(serie);
      throw new NumeracionAgotadaError(
        estado[0] && !estado[0].activa
          ? `La serie ${rotulo} esta desactivada: no se le pueden asignar numeros`
          : `La numeracion de la serie ${rotulo} esta agotada`,
      );
    }

    return String(f.asignado).padStart(8, '0');
  },

  /**
   * Adelanta `proximo_numero` cuando el alta trajo el numero escrito a mano.
   *
   * Sin esto, las dos formas de numerar se pisan: alguien transcribe a mano
   * la FC A 00001-00000043 cuando la serie venia en 43, el `proximo_numero`
   * se queda en 43, y la primera alta automatica de esa serie pide un numero
   * ya emitido y recibe un 409 que nadie va a poder explicar.
   *
   * Mantener la serie al dia tambien importa para el dia que se encienda
   * `lo_numera_el_sistema` en un tipo que hasta entonces se transcribia: el
   * punto de partida ya esta bien y no hay que ir a arreglarlo.
   *
   * Solo adelanta, nunca retrocede: un numero viejo cargado tarde no mueve la
   * serie hacia atras.
   */
  async sincronizarSerie(
    cliente: PoolClient,
    datos: { tipo: string; letra: string; puntoVenta: string; numero: string },
  ): Promise<void> {
    await cliente.query(
      `INSERT INTO series_comprobantes (tipo, letra, punto_venta, proximo_numero)
       VALUES ($1::tipo_comprobante, $2::letra_comprobante,
               lpad($3::text, 5, '0'),
               least($4::bigint + 1, 100000000))
       ON CONFLICT (tipo, letra, punto_venta) DO UPDATE
          SET proximo_numero = greatest(series_comprobantes.proximo_numero,
                                        least(excluded.proximo_numero, 100000000))`,
      [datos.tipo, datos.letra, datos.puntoVenta, datos.numero],
    );
  },

  /**
   * Inserta la cabecera con los totales ya calculados de los renglones.
   *
   * Toda la aritmetica va en SQL sobre `numeric`, nunca en coma flotante de
   * JavaScript, y en ESTE orden exacto:
   *
   *   1. neto de cada renglon      round(importe_lista * (100 - dto_linea) / 100, 2)
   *   2. neto por alicuota         suma EXACTA de los netos de esa alicuota
   *   3. base de cada alicuota     round(neto_alicuota * (100 - dto_cabecera) / 100, 2)
   *   4. IVA de cada alicuota      round(base_alicuota * alicuota / 100, 2)
   *   5. total_sin_iva = suma de las bases; total_iva = suma de los IVA
   *
   * **Por que el descuento de cabecera se prorratea POR ALICUOTA** y no sobre
   * el total: si una factura tiene renglones al 21 % y al 10,5 %, el descuento
   * tiene que bajar las dos bases en proporcion. Aplicado sobre el total, el
   * IVA dejaria de corresponder a su base imponible, que es justamente lo que
   * un comprobante tiene que poder demostrar.
   *
   * **Por que el IVA se calcula por alicuota y no sumando el de cada renglon.**
   * `round(a + b) != round(a) + round(b)`: dos renglones de 0.03 al 21 % dan
   * 0.01 cada uno sumando por renglon (0.02) y 0.01 en total calculando sobre
   * la base de la alicuota. El criterio fiscal es el segundo —una base y un
   * IVA por alicuota—, asi que la cabecera manda y
   * `detalle_comprobantes.total_iva` queda informativo.
   *
   * La normalizacion de la numeracion (`lpad`) tambien va aqui, por las filas
   * que entren por otro camino que la API.
   */
  async crear(
    cliente: PoolClient,
    datos: {
      idPartner: string;
      idArchivo: string | null;
      idListaPrecio: string | null;
      idCuenta?: string | null;
      idCaja?: string | null;
      tipo: string;
      letra: string;
      moneda?: 'ARS' | 'USD';
      puntoVenta: string;
      numero: string;
      fechaEmision: string | null;
      fechaVencimiento?: string | null;
      estado?: string;
      porcentajeDto: number;
      renglones: readonly RenglonParaInsertar[];
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_comprobante: string }>(
      `WITH renglon AS (
         SELECT * FROM unnest($10::numeric[], $11::numeric[], $12::numeric[])
                  AS r(importe_lista, dto_linea, alicuota)
       ),
       por_alicuota AS (
         SELECT alicuota,
                sum(round(importe_lista * (100 - dto_linea) / 100, 2)) AS neto
           FROM renglon
          GROUP BY alicuota
       ),
       base AS (
         SELECT alicuota,
                round(neto * (100 - $9::numeric) / 100, 2) AS base
           FROM por_alicuota
       )
       INSERT INTO comprobantes
              (id_partner, id_archivo, id_lista_precio, tipo, letra, punto_venta, numero,
               fecha_emision, porcentaje_dto, total_sin_iva, total_iva, moneda,
               fecha_vencimiento, estado, id_cuenta, id_caja)
       SELECT $1::uuid, $2::uuid, $3::uuid,
              $4::tipo_comprobante, $5::letra_comprobante,
              lpad($6::text, 5, '0'), lpad($7::text, 8, '0'),
              coalesce($8::date, CURRENT_DATE),
              $9::numeric,
              coalesce(sum(base), 0),
              coalesce(sum(round(base * alicuota / 100, 2)), 0),
              $13::varchar(3),
              $14::date,
              $15::varchar(25),
              $16::uuid,
              $17::uuid
         FROM base
       RETURNING id_comprobante`,
      [
        datos.idPartner,
        datos.idArchivo,
        datos.idListaPrecio,
        datos.tipo,
        datos.letra,
        datos.puntoVenta,
        datos.numero,
        datos.fechaEmision,
        datos.porcentajeDto,
        datos.renglones.map((r) => r.importeLista),
        datos.renglones.map((r) => r.porcentajeDto),
        datos.renglones.map((r) => r.porcentajeIva),
        datos.moneda ?? 'ARS',
        datos.fechaVencimiento ?? null,
        datos.estado ?? 'nuevo',
        datos.idCuenta ?? null,
        datos.idCaja ?? null,
      ],
    );

    const f = rows[0];
    if (!f) throw new Error('INSERT de comprobante no devolvio fila');
    return f.id_comprobante;
  },

  /** Los renglones, en un solo INSERT dentro de la misma transaccion. */
  async insertarRenglones(
    cliente: PoolClient,
    idComprobante: string,
    renglones: readonly RenglonParaInsertar[],
  ): Promise<number> {
    const { rowCount } = await cliente.query(
      `INSERT INTO detalle_comprobantes
              (id_comprobante, id_producto, cantidad,
               importe_lista, porcentaje_dto, porcentaje_iva)
       SELECT $1::uuid, r.id_producto, r.cantidad,
              round(r.importe_lista, 2), r.dto, r.iva
         FROM unnest($2::uuid[], $3::numeric[], $4::numeric[],
                     $5::numeric[], $6::numeric[])
                AS r(id_producto, cantidad, importe_lista, dto, iva)`,
      [
        idComprobante,
        renglones.map((r) => r.idProducto),
        renglones.map((r) => r.cantidad),
        renglones.map((r) => r.importeLista),
        renglones.map((r) => r.porcentajeDto),
        renglones.map((r) => r.porcentajeIva),
      ],
    );
    return rowCount ?? 0;
  },

  /**
   * Vincula o desvincula el PDF. Devuelve false si el testigo de concurrencia
   * no coincide.
   *
   * Es el unico UPDATE del modulo, y toca una sola columna: lo fiscal no se
   * edita. `fecha_actualizacion` la pone el trigger
   * `comprobantes_set_fecha_actualizacion`.
   */
  async actualizar(
    idComprobante: string,
    cambios: {
      idArchivo?: string | null | undefined;
      estado?: string | undefined;
      fechaVencimiento?: string | null | undefined;
      idCuenta?: string | null | undefined;
      idCaja?: string | null | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
    cliente?: PoolClient,
  ): Promise<boolean> {
    const tocaArchivo = cambios.idArchivo !== undefined;
    const tocaVencimiento = cambios.fechaVencimiento !== undefined;
    const tocaCuenta = cambios.idCuenta !== undefined;
    const tocaCaja = cambios.idCaja !== undefined;

    const sql = `UPDATE comprobantes
          SET id_archivo = CASE WHEN $2::boolean THEN $3::uuid ELSE id_archivo END,
              estado = coalesce($4::varchar(25), estado),
              fecha_vencimiento = CASE WHEN $5::boolean THEN $6::date ELSE fecha_vencimiento END,
              id_cuenta = CASE WHEN $7::boolean THEN $8::uuid ELSE id_cuenta END,
              id_caja = CASE WHEN $9::boolean THEN $10::uuid ELSE id_caja END
        WHERE id_comprobante = $1
          AND ($11::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $11::timestamptz))`;
    const params = [
      idComprobante,
      tocaArchivo,
      tocaArchivo ? cambios.idArchivo : null,
      cambios.estado ?? null,
      tocaVencimiento,
      tocaVencimiento ? cambios.fechaVencimiento : null,
      tocaCuenta,
      tocaCuenta ? cambios.idCuenta : null,
      tocaCaja,
      tocaCaja ? cambios.idCaja : null,
      cambios.fechaActualizacionEsperada ?? null,
    ];
    const { rowCount } = cliente ? await cliente.query(sql, params) : await query(sql, params);
    return (rowCount ?? 0) > 0;
  },
};
