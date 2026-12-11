/**
 * Esquemas de entrada de comprobantes.
 *
 * Los dos enums espejan `tipo_comprobante` y `letra_comprobante` del schema.
 * No se validan uno contra el otro ni contra la condicion de IVA del partner:
 * la base tiene los dos enums por separado, sin CHECK cruzado, y la tabla de
 * combinaciones validas todavia no existe. Es la misma deuda abierta en
 * partner <-> lista de precios.
 *
 * `puntoVenta` y `numero` son CADENAS de digitos, no numeros: en la base son
 * `varchar` con un CHECK de solo digitos y los ceros de adelante son parte
 * del numero impreso. Se normalizan a 5 y 8 digitos al entrar (ver abajo).
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

const booleanoDeQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Espeja el enum `tipo_comprobante`. */
export const tipoComprobante = z.enum([
  'PPTO',
  'R',
  'FC',
  'FCE',
  'NC',
  'NCE',
  'ND',
  'RC',
  'OP',
]);

/** Espeja el enum `letra_comprobante`. */
export const letraComprobante = z.enum(['A', 'B', 'C', 'E', 'M', 'X']);

/** Moneda del comprobante (ARS o USD). */
export const monedaComprobante = z.enum(['ARS', 'USD']);

/** Estado de seguimiento del comprobante. */
export const estadoComprobante = z.enum([
  'borrador',
  'nuevo',
  'enviado',
  'aceptado',
  'rechazado',
  'parcialmente_pagado',
  'pagado',
  'vencido',
  'anulado',
]);

/**
 * Numeracion.
 *
 * El `regex` da `formato_invalido` cuando llega algo que no es un digito, y
 * el `transform` completa con ceros a la izquierda ANTES de que el valor
 * llegue al servicio. La normalizacion no es cosmetica: `comprobantes_
 * numeracion_uq` es sobre el texto guardado, asi que sin padding "42" y
 * "00000042" serian dos facturas distintas para la base y la misma factura
 * para la persona que la carga.
 */
const digitos = (largo: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^[0-9]{1,${largo}}$`), `solo digitos, hasta ${largo}`)
    .transform((v) => v.padStart(largo, '0'));

export const puntoVentaSchema = digitos(5);
export const numeroComprobante = digitos(8);

/*
 * Que tipos numera el sistema NO es una constante de este archivo.
 *
 * Era `TIPOS_QUE_NUMERA_EL_SISTEMA = ['PPTO']` y se elimino en la migracion
 * 007: ahora es `tipos_comprobantes.lo_numera_el_sistema`, que la usuaria
 * edita desde Configuracion. Dejar la constante al lado de la tabla era la
 * forma seguro de que alguien cambie la tabla, el panel deje de pedir el
 * numero y el servidor siga exigiendolo.
 */

/* Topes de las columnas: numeric(14,2) y numeric(14,4). Acotarlos aqui
   convierte un desborde de la base (error 500 crudo) en un 400 con campo. */
const MAX_IMPORTE = 999_999_999_999.99;
const MAX_CANTIDAD = 9_999_999_999.9999;

/**
 * Un renglon.
 *
 * `importeLista` es el importe del renglon ENTERO antes del descuento de
 * linea, no el unitario: el unitario se deriva dividiendo por `cantidad`. El
 * esquema no guarda las dos cosas porque en cuanto hay un redondeo quedan dos
 * verdades y despues no se sabe cual vale.
 *
 * Lo que NO se recibe, porque son columnas generadas:
 *   * `neto`     = round(importe_lista * (100 - porcentaje_dto) / 100, 2)
 *   * `totalIva` = round(neto * porcentaje_iva / 100, 2)
 */
/*
 * `z.number()` y NO `z.coerce.number()` en los campos de plata del cuerpo.
 *
 * `coerce` pasa el valor por `Number()` antes de validar, y `Number(null)` es
 * `0`: un renglon con `"importeLista": null` entraba como un renglon de cero
 * pesos en lugar de dar 400. Tambien convierte un campo ausente en `NaN`, que
 * el mapeo reporta como `tipo_invalido` en vez de `requerido`.
 *
 * En un cuerpo JSON la coercion no hace falta —los numeros llegan como
 * numeros— y lo unico que agrega es aceptar basura en silencio. En los filtros
 * de query si hace falta, porque ahi todo llega como texto.
 */
const renglonComprobante = z
  .object({
    idProducto: uuidSchema,
    cantidad: z.number().positive().max(MAX_CANTIDAD),
    importeLista: z.number().min(0).max(MAX_IMPORTE),
    /** Descuento de linea. Baja el importe de verdad. */
    porcentajeDto: z.number().min(0).max(100).default(0),
    porcentajeIva: z.number().min(0).max(100),
  })
  .strict();

export const listarComprobantesQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    /** Sobre `numero` Y la razon social del partner. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    tipo: tipoComprobante.optional(),
    letra: letraComprobante.optional(),
    moneda: monedaComprobante.optional(),
    estado: estadoComprobante.optional(),
    /* Se normaliza igual que en el alta, para que filtrar por "7" encuentre
       los que estan guardados como "00007". */
    puntoVenta: puntoVentaSchema.optional(),
    idPartner: uuidSchema.optional(),
    /* Sobre `fecha_emision`, no sobre `fecha_creacion`: quien busca "las
       facturas de noviembre" quiere las emitidas en noviembre. */
    desde: z.string().date('debe ser una fecha AAAA-MM-DD').optional(),
    hasta: z.string().date('debe ser una fecha AAAA-MM-DD').optional(),
    /** `false` trae los comprobantes a los que todavia les falta el PDF. */
    conArchivo: booleanoDeQuery.optional(),
  })
  .strict()
  .refine((d) => d.desde === undefined || d.hasta === undefined || d.desde <= d.hasta, {
    message: 'desde no puede ser posterior a hasta',
    path: ['desde'],
  });

export const comprobanteIdParams = z.object({ id: uuidSchema }).strict();

/**
 * Alta de cabecera y renglones en UNA llamada.
 *
 * Los totales de la cabecera no se reciben: los suma el backend a partir de
 * los renglones, con la misma aritmetica que las columnas generadas. Si se
 * recibieran y no coincidieran, habria dos verdades sobre cuanto sale el
 * comprobante.
 */
export const crearComprobanteBody = z
  .object({
    /* idPartner y no idCliente: un comprobante puede ser de un proveedor
       (una OP), y ahi "cliente" seria falso. Es el mismo uuid que
       GET /partners devuelve como idCliente. */
    idPartner: uuidSchema,
    tipo: tipoComprobante,
    letra: letraComprobante,
    moneda: monedaComprobante.default('ARS'),
    puntoVenta: puntoVentaSchema,
    /**
     * Opcional solo para los tipos cuya configuracion tiene
     * `lo_numera_el_sistema` en true (`tipos_comprobantes`, migracion 007).
     *
     * La regla no se puede escribir aca por dos motivos: depende de una
     * consulta a la base, y un `refine` de Zod emite un issue custom que el
     * mapeo de codigos traduce a `invalido` cuando el cliente necesita
     * `requerido`. El servicio la aplica con ese codigo exacto.
     */
    numero: numeroComprobante.optional(),
    /** Sin fecha, `CURRENT_DATE` (es el default de la columna). */
    fechaEmision: z.string().date('debe ser una fecha AAAA-MM-DD').optional(),
    /** Fecha de vencimiento o validez del presupuesto; si se omite se calcula con el plazo del tipo. */
    fechaVencimiento: z.string().date('debe ser una fecha AAAA-MM-DD').nullable().optional(),
    /** Estado inicial de seguimiento (por omision `nuevo`). */
    estado: estadoComprobante.default('nuevo'),
    /**
     * Descuento de cabecera. Baja el importe: se prorratea por alicuota de
     * IVA sobre la suma de los netos de renglon. Es ADEMAS del descuento de
     * cada linea, y se aplica despues.
     */
    porcentajeDto: z.number().min(0).max(100).default(0),
    /** El PDF, ya subido con POST /archivos. */
    idArchivo: uuidSchema.optional(),
    /** Lista de precios aplicada al comprobante (por defecto la del partner). */
    idListaPrecio: uuidSchema.optional(),
    /** Cuenta de imputacion por defecto (si se omite, Basalto). */
    idCuenta: uuidSchema.nullable().optional(),
    /** Caja de imputacion por defecto (si se omite, bancarizada ARS o caja USD). */
    idCaja: uuidSchema.nullable().optional(),
    /* El tope no es un limite del negocio sino de la peticion: una cabecera
       con decenas de miles de renglones es un problema de disponibilidad
       (A.8.6), no una factura. */
    renglones: z.array(renglonComprobante).min(1).max(500),
  })
  .strict();

/**
 * Edicion.
 *
 * Un solo campo: `idArchivo`. `null` desvincula sin borrar el archivo (la FK
 * es ON DELETE SET NULL y el archivo sigue en el explorador).
 *
 * El tipo, la letra, la numeracion, el partner, la fecha y los renglones NO
 * se editan: un comprobante emitido es un documento, y si se pudiera editar,
 * el PDF adjunto y los datos dejarian de decir lo mismo. `strict()` hace que
 * cualquier otro campo vuelva como `campo_no_permitido`.
 */
export const actualizarComprobanteBody = z
  .object({
    idArchivo: uuidSchema.nullable().optional(),
    estado: estadoComprobante.optional(),
    fechaVencimiento: z.string().date('debe ser una fecha AAAA-MM-DD').nullable().optional(),
    idCuenta: uuidSchema.nullable().optional(),
    idCaja: uuidSchema.nullable().optional(),
    /** Testigo de concurrencia. Si llega viejo, 409. */
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.idArchivo !== undefined ||
      d.estado !== undefined ||
      d.fechaVencimiento !== undefined ||
      d.idCuenta !== undefined ||
      d.idCaja !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

export const enviarComprobanteCorreoBody = z
  .object({
    /** Correo alternativo cuando el partner no tiene contacto cargado o se desea enviar a otro. */
    email: z.string().trim().email('debe ser un correo valido').max(254).optional(),
    /** Nota opcional que se agrega al cuerpo del correo. */
    mensaje: z.string().trim().max(1000).optional(),
    /** Si es true y el comprobante esta en borrador/nuevo, pasa a estado `enviado`. */
    marcarComoEnviado: z.boolean().default(true),
  })
  .strict();

export type ListarComprobantesQuery = z.infer<typeof listarComprobantesQuery>;
export type ComprobanteIdParams = z.infer<typeof comprobanteIdParams>;
export type CrearComprobanteBody = z.infer<typeof crearComprobanteBody>;
export type ActualizarComprobanteBody = z.infer<typeof actualizarComprobanteBody>;
export type EnviarComprobanteCorreoBody = z.infer<typeof enviarComprobanteCorreoBody>;
export type RenglonEntrada = z.infer<typeof renglonComprobante>;
