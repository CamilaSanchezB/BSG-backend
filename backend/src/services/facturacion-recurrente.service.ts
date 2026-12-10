/**
 * Motor de facturacion recurrente para partners de tipos abonados
 * (`tipos_partners.genera_factura_recurrente = true`).
 *
 * Lee los campos dinamicos definidos en `esquema_campos` y `partners.detalle`
 * (frecuencia, fecha de inicio del servicio y servicios suscriptos), resuelve
 * los precios desde la lista de precios del partner y genera comprobantes
 * `FC` de forma idempotente (tabla `facturacion_recurrente_log`).
 */
import { query, withTransaction } from '../config/db.js';
import {
  comprobantesRepository,
  etiquetaComprobante,
  type RenglonParaInsertar,
} from '../repositories/comprobantes.repository.js';
import { configuracionComprobantesRepository } from '../repositories/configuracion-comprobantes.repository.js';
import { listasPreciosDetalleRepository } from '../repositories/listas-precios-detalle.repository.js';
import {
  FRECUENCIAS_FACTURACION,
  type DefinicionCampo,
  type FrecuenciaFacturacion,
} from '../schemas/tipos-partners.schema.js';
import { auditar } from '../utils/audit.js';
import { logger } from '../utils/logger.js';
import type { UsuarioAutenticado } from '../types/auth.js';

export interface ServicioSuscripto {
  idProducto: string;
  cantidad: number;
  porcentajeDto?: number | undefined;
}

export interface DatosAbono {
  frecuencia: FrecuenciaFacturacion;
  fechaInicio: string;
  servicios: ServicioSuscripto[];
}

export interface FacturaGeneradaResumen {
  idPartner: string;
  codigoPartner: string;
  razonSocial: string;
  idComprobante: string;
  etiqueta: string;
  periodoFecha: string;
}

export interface ResultadoFacturacionRecurrente {
  fechaCorte: string;
  generadas: FacturaGeneradaResumen[];
  omitidas: { idPartner: string; razonSocial: string; motivo: string }[];
  errores: { idPartner: string; razonSocial: string; error: string }[];
}

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PERIODOS_POR_CORRIDA = 12;

export function fechaHoyArgentina(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const anio = partes.find((p) => p.type === 'year')?.value ?? '2026';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
  return `${anio}-${mes}-${dia}`;
}

/** Suma una frecuencia a una fecha YYYY-MM-DD preservando fin de mes. */
export function sumarFrecuencia(fechaISO: string, frecuencia: FrecuenciaFacturacion): string {
  const [anioStr, mesStr, diaStr] = fechaISO.split('-');
  const anio = Number(anioStr);
  const mes = Number(mesStr); // 1..12
  const dia = Number(diaStr);

  if (frecuencia === 'semanal' || frecuencia === 'quincenal') {
    const d = new Date(Date.UTC(anio, mes - 1, dia));
    d.setUTCDate(d.getUTCDate() + (frecuencia === 'semanal' ? 7 : 15));
    return d.toISOString().slice(0, 10);
  }

  const mesesASumar: Record<Exclude<FrecuenciaFacturacion, 'semanal' | 'quincenal'>, number> = {
    mensual: 1,
    bimestral: 2,
    trimestral: 3,
    semestral: 6,
    anual: 12,
  };

  const totalMeses = (mes - 1) + mesesASumar[frecuencia];
  const nuevoAnio = anio + Math.floor(totalMeses / 12);
  const nuevoMes = (totalMeses % 12) + 1;
  const ultimoDiaMes = new Date(Date.UTC(nuevoAnio, nuevoMes, 0)).getUTCDate();
  const nuevoDia = Math.min(dia, ultimoDiaMes);

  return `${String(nuevoAnio).padStart(4, '0')}-${String(nuevoMes).padStart(2, '0')}-${String(nuevoDia).padStart(2, '0')}`;
}

/**
 * Extrae los datos de abono desde el `detalle` dinamico usando el
 * `esquema_campos` del tipo de partner. Devuelve null si falta alguno.
 */
export function extraerDatosAbono(
  esquemaCampos: readonly DefinicionCampo[],
  detalle: Record<string, unknown>,
): DatosAbono | null {
  const campoFrecuencia = esquemaCampos.find((c) => c.tipo === 'frecuencia');
  const campoFecha =
    esquemaCampos.find((c) => c.tipo === 'fecha' && /inicio/i.test(c.clave)) ??
    esquemaCampos.find((c) => c.tipo === 'fecha');
  const campoServicios = esquemaCampos.find((c) => c.tipo === 'servicios');

  const rawFrecuencia = detalle[campoFrecuencia?.clave ?? 'frecuencia'];
  const rawFecha = detalle[campoFecha?.clave ?? 'fecha_inicio_servicio'];
  const rawServicios = detalle[campoServicios?.clave ?? 'servicios_suscriptos'];

  if (
    typeof rawFrecuencia !== 'string' ||
    !(FRECUENCIAS_FACTURACION as readonly string[]).includes(rawFrecuencia)
  ) {
    return null;
  }

  if (typeof rawFecha !== 'string' || !FECHA_ISO_RE.test(rawFecha)) {
    return null;
  }

  if (!Array.isArray(rawServicios) || rawServicios.length === 0) {
    return null;
  }

  const servicios: ServicioSuscripto[] = [];
  for (const item of rawServicios) {
    if (typeof item !== 'object' || item === null) return null;
    const reg = item as Record<string, unknown>;
    if (typeof reg.idProducto !== 'string' || reg.idProducto.length < 10) return null;
    const cantidad = Number(reg.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) return null;
    const porcentajeDto =
      reg.porcentajeDto !== undefined && reg.porcentajeDto !== null
        ? Number(reg.porcentajeDto)
        : 0;
    servicios.push({
      idProducto: reg.idProducto,
      cantidad,
      porcentajeDto: Number.isFinite(porcentajeDto) && porcentajeDto >= 0 ? porcentajeDto : 0,
    });
  }

  return {
    frecuencia: rawFrecuencia as FrecuenciaFacturacion,
    fechaInicio: rawFecha,
    servicios,
  };
}

/**
 * Calcula la proxima fecha de facturacion para guardar en `partners.proxima_facturacion`.
 */
export function calcularProximaFacturacion(
  esquemaCampos: readonly DefinicionCampo[],
  detalle: Record<string, unknown>,
  generaFacturaRecurrente: boolean,
  ultimaFacturacion: string | null,
): string | null {
  if (!generaFacturaRecurrente) return null;
  const datos = extraerDatosAbono(esquemaCampos, detalle);
  if (!datos) return null;
  if (ultimaFacturacion && FECHA_ISO_RE.test(ultimaFacturacion)) {
    return sumarFrecuencia(ultimaFacturacion, datos.frecuencia);
  }
  return datos.fechaInicio;
}

function resolverLetraFactura(
  letraPorOmision: string | null,
  condicionIva: string | null,
): string {
  if (letraPorOmision) return letraPorOmision;
  if (condicionIva === 'responsable inscripto') return 'A';
  return 'B';
}

interface PartnerVencidoFila {
  id_partner: string;
  codigo: string;
  razon_social: string;
  id_lista_precio: string;
  condicion_iva: string | null;
  detalle: Record<string, unknown> | null;
  proxima_facturacion: string;
  esquema_campos: DefinicionCampo[] | null;
}

export const facturacionRecurrenteService = {
  async ejecutarPendientes(
    actor?: UsuarioAutenticado,
    contexto?: { ip?: string | undefined; requestId?: string | undefined },
  ): Promise<ResultadoFacturacionRecurrente> {
    const fechaCorte = fechaHoyArgentina();
    const resultado: ResultadoFacturacionRecurrente = {
      fechaCorte,
      generadas: [],
      omitidas: [],
      errores: [],
    };

    const configFc = await configuracionComprobantesRepository.obtenerTipo('FC');
    if (!configFc || !configFc.activo) {
      logger.warn('Facturacion recurrente omitida: el tipo de comprobante FC no esta activo');
      return resultado;
    }

    const { rows: candidatos } = await query<PartnerVencidoFila>(
      `SELECT p.id_partner,
              p.codigo,
              p.razon_social,
              p.id_lista_precio,
              p.condicion_iva::text AS condicion_iva,
              p.detalle,
              to_char(p.proxima_facturacion, 'YYYY-MM-DD') AS proxima_facturacion,
              tp.esquema_campos
         FROM partners p
         JOIN tipos_partners tp ON tp.id_tipo_partner = p.id_tipo_partner
        WHERE p.activo
          AND tp.activo
          AND tp.genera_factura_recurrente
          AND p.proxima_facturacion IS NOT NULL
          AND p.proxima_facturacion <= $1::date
        ORDER BY p.proxima_facturacion ASC, p.razon_social ASC`,
      [fechaCorte],
    );

    const puntoVenta = configFc.puntoVentaPorOmision ?? '00001';
    const porcentajeIva = configFc.porcentajeIvaPorOmision ?? 21;

    for (const p of candidatos) {
      const esquema = Array.isArray(p.esquema_campos) ? p.esquema_campos : [];
      const detalle = p.detalle ?? {};
      const datos = extraerDatosAbono(esquema, detalle);

      if (!datos) {
        resultado.omitidas.push({
          idPartner: p.id_partner,
          razonSocial: p.razon_social,
          motivo: 'Faltan datos de frecuencia, fecha de inicio o servicios suscriptos',
        });
        continue;
      }

      const idsProductos = [...new Set(datos.servicios.map((s) => s.idProducto))];
      const preciosLista = await listasPreciosDetalleRepository.listar(p.id_lista_precio, {
        productos: idsProductos,
        limite: idsProductos.length + 10,
        desplazamiento: 0,
      });

      const mapaPrecios = new Map(
        preciosLista.items.map((item) => [item.idProducto, item]),
      );

      const renglones: RenglonParaInsertar[] = [];
      let faltantePrecio: string | null = null;

      for (const srv of datos.servicios) {
        const precioInfo = mapaPrecios.get(srv.idProducto);
        if (!precioInfo || precioInfo.precioResuelto === null) {
          faltantePrecio = srv.idProducto;
          break;
        }
        renglones.push({
          idProducto: srv.idProducto,
          cantidad: srv.cantidad,
          importeLista: precioInfo.precioResuelto,
          porcentajeDto: srv.porcentajeDto ?? 0,
          porcentajeIva,
        });
      }

      if (faltantePrecio !== null || renglones.length === 0) {
        resultado.omitidas.push({
          idPartner: p.id_partner,
          razonSocial: p.razon_social,
          motivo:
            'Uno o mas servicios suscriptos no tienen precio configurado en la lista de precios del partner',
        });
        continue;
      }

      const letra = resolverLetraFactura(configFc.letraPorOmision, p.condicion_iva);
      let periodoActual = p.proxima_facturacion;
      let iteraciones = 0;

      while (periodoActual <= fechaCorte && iteraciones < MAX_PERIODOS_POR_CORRIDA) {
        iteraciones += 1;
        const siguientePeriodo = sumarFrecuencia(periodoActual, datos.frecuencia);

        try {
          const emitida = await withTransaction(async (cliente) => {
            const { rowCount: yaExiste } = await cliente.query(
              `SELECT 1 FROM facturacion_recurrente_log
                WHERE id_partner = $1 AND periodo_fecha = $2::date`,
              [p.id_partner, periodoActual],
            );

            if ((yaExiste ?? 0) > 0) {
              await cliente.query(
                `UPDATE partners
                    SET ultima_facturacion = GREATEST(coalesce(ultima_facturacion, $2::date), $2::date),
                        proxima_facturacion = $3::date
                  WHERE id_partner = $1`,
                [p.id_partner, periodoActual, siguientePeriodo],
              );
              return null;
            }

            const numero = await comprobantesRepository.siguienteNumero(cliente, {
              tipo: 'FC',
              letra,
              puntoVenta,
            });

            const idComprobante = await comprobantesRepository.crear(cliente, {
              idPartner: p.id_partner,
              idArchivo: null,
              idListaPrecio: p.id_lista_precio,
              tipo: 'FC',
              letra,
              puntoVenta,
              numero,
              fechaEmision: periodoActual,
              porcentajeDto: 0,
              renglones,
            });

            await comprobantesRepository.insertarRenglones(cliente, idComprobante, renglones);

            await cliente.query(
              `INSERT INTO facturacion_recurrente_log (id_partner, id_comprobante, periodo_fecha)
               VALUES ($1, $2, $3::date)`,
              [p.id_partner, idComprobante, periodoActual],
            );

            await cliente.query(
              `UPDATE partners
                  SET ultima_facturacion = $2::date,
                      proxima_facturacion = $3::date
                WHERE id_partner = $1`,
              [p.id_partner, periodoActual, siguientePeriodo],
            );

            return {
              idComprobante,
              etiqueta: etiquetaComprobante({ tipo: 'FC', letra, puntoVenta, numero }),
            };
          });

          if (emitida) {
            resultado.generadas.push({
              idPartner: p.id_partner,
              codigoPartner: p.codigo,
              razonSocial: p.razon_social,
              idComprobante: emitida.idComprobante,
              etiqueta: emitida.etiqueta,
              periodoFecha: periodoActual,
            });

            auditar({
              accion: 'registro.creado',
              idUsuario: actor?.idUsuario ?? null,
              entidad: 'comprobantes',
              idEntidad: emitida.idComprobante,
              resultado: 'exito',
              ip: contexto?.ip,
              requestId: contexto?.requestId,
              metadatos: {
                origen: 'facturacion_recurrente',
                etiqueta: emitida.etiqueta,
                idPartner: p.id_partner,
                periodoFecha: periodoActual,
                frecuencia: datos.frecuencia,
                renglones: renglones.length,
              },
            });
          }
        } catch (err) {
          const mensaje = err instanceof Error ? err.message : 'Error desconocido';
          logger.error(
            { err, idPartner: p.id_partner, periodoFecha: periodoActual },
            'Error al generar factura recurrente',
          );
          resultado.errores.push({
            idPartner: p.id_partner,
            razonSocial: p.razon_social,
            error: mensaje,
          });
          break;
        }

        periodoActual = siguientePeriodo;
      }
    }

    if (resultado.generadas.length > 0) {
      logger.info(
        { cantidad: resultado.generadas.length, fechaCorte },
        'Facturacion recurrente completada',
      );
    }

    return resultado;
  },
};
