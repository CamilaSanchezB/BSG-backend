/**
 * Sincronizacion diaria de la cotizacion del dolar oficial (DolarAPI).
 *
 * Consulta `GET https://dolarapi.com/v1/dolares/oficial` una vez por dia a las
 * 08:00 (hora Argentina) y guarda el valor vendedor en `tipos_cambio` para la
 * fecha del dia, actualizando tambien la referencia global en
 * `configuracion_financiera`.
 *
 * Si ya existe una cotizacion cargada para la fecha de hoy (automatica o
 * manual), la sincronizacion programada la respeta y no la pisa.
 */
import { z } from 'zod';

import { env } from '../config/env.js';
import { cuentasRepository, type TipoCambioDiario } from '../repositories/cuentas.repository.js';
import { logger } from '../utils/logger.js';

const TIMEOUT_API_MS = 10_000;

const dolarOficialSchema = z.object({
  moneda: z.string().optional(),
  casa: z.string().optional(),
  nombre: z.string().optional(),
  compra: z.number().finite().positive().nullable().optional(),
  venta: z.number().finite().positive(),
  fechaActualizacion: z.string().optional(),
});

export interface PartesFechaZona {
  readonly fechaIso: string;
  readonly anio: number;
  readonly mes: number;
  readonly dia: number;
  readonly hora: number;
  readonly minuto: number;
  readonly segundo: number;
}

export interface ResultadoSincronizacionDolar {
  readonly estado: 'actualizado' | 'ya_cargado';
  readonly fecha: string;
  readonly registro: TipoCambioDiario;
  readonly compra?: number | null;
  readonly venta?: number;
  readonly fechaActualizacionApi?: string | null;
}

export interface OpcionesSincronizacion {
  readonly forzar?: boolean;
  readonly ahora?: Date;
  readonly url?: string;
  readonly timeZone?: string;
  readonly fetchFn?: typeof fetch;
}

export function partesEnZonaHoraria(
  ahora: Date,
  timeZone: string = env.DOLAR_SYNC_TZ,
): PartesFechaZona {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const mapa = new Map<string, string>();
  for (const parte of formatter.formatToParts(ahora)) {
    mapa.set(parte.type, parte.value);
  }

  const anio = Number(mapa.get('year'));
  const mes = Number(mapa.get('month'));
  const dia = Number(mapa.get('day'));
  const hora = Number(mapa.get('hour'));
  const minuto = Number(mapa.get('minute'));
  const segundo = Number(mapa.get('second'));

  const fechaIso = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  return { fechaIso, anio, mes, dia, hora, minuto, segundo };
}

/**
 * Calcula los milisegundos hasta la proxima ocurrencia de `horaObjetivo:00:00`
 * en la zona horaria indicada (por defecto 08:00 America/Argentina/Buenos_Aires).
 */
export function msHastaProximaEjecucion(
  ahora: Date,
  horaObjetivo: number = env.DOLAR_SYNC_HORA,
  timeZone: string = env.DOLAR_SYNC_TZ,
): number {
  const partes = partesEnZonaHoraria(ahora, timeZone);

  const yaPasoHoy =
    partes.hora > horaObjetivo ||
    (partes.hora === horaObjetivo && (partes.minuto > 0 || partes.segundo > 0));

  const fechaObjetivo = new Date(
    Date.UTC(partes.anio, partes.mes - 1, partes.dia + (yaPasoHoy ? 1 : 0)),
  );
  const anioObj = fechaObjetivo.getUTCFullYear();
  const mesObj = fechaObjetivo.getUTCMonth() + 1;
  const diaObj = fechaObjetivo.getUTCDate();

  const estimadoUtc = Date.UTC(anioObj, mesObj - 1, diaObj, horaObjetivo, 0, 0);
  const partesEstimado = partesEnZonaHoraria(new Date(estimadoUtc), timeZone);
  const localComoUtc = Date.UTC(
    partesEstimado.anio,
    partesEstimado.mes - 1,
    partesEstimado.dia,
    partesEstimado.hora,
    partesEstimado.minuto,
    partesEstimado.segundo,
  );
  const offsetMs = localComoUtc - estimadoUtc;
  const objetivoUtc = estimadoUtc - offsetMs;

  return Math.max(1_000, objetivoUtc - ahora.getTime());
}

export function debeSincronizarAlArranque(
  ahora: Date,
  horaObjetivo: number = env.DOLAR_SYNC_HORA,
  timeZone: string = env.DOLAR_SYNC_TZ,
): boolean {
  const partes = partesEnZonaHoraria(ahora, timeZone);
  return partes.hora >= horaObjetivo;
}

function formatearNumeroAr(valor: number): string {
  return valor.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const tipoCambioSyncService = {
  async sincronizarDolarOficialHoy(
    opciones: OpcionesSincronizacion = {},
  ): Promise<ResultadoSincronizacionDolar> {
    const {
      forzar = false,
      ahora = new Date(),
      url = env.DOLAR_API_URL,
      timeZone = env.DOLAR_SYNC_TZ,
      fetchFn = fetch,
    } = opciones;

    const { fechaIso: fechaHoy } = partesEnZonaHoraria(ahora, timeZone);

    if (!forzar) {
      const existente = await cuentasRepository.obtenerTipoCambioExacto(fechaHoy);
      if (existente) {
        return {
          estado: 'ya_cargado',
          fecha: fechaHoy,
          registro: existente,
        };
      }
    }

    const respuesta = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_API_MS),
    });

    if (!respuesta.ok) {
      throw new Error(
        `DolarAPI respondio con estado HTTP ${respuesta.status} al consultar ${url}`,
      );
    }

    const cuerpo: unknown = await respuesta.json();
    const parseado = dolarOficialSchema.safeParse(cuerpo);
    if (!parseado.success) {
      throw new Error(`Respuesta invalida de DolarAPI: ${parseado.error.message}`);
    }

    const { compra, venta, fechaActualizacion } = parseado.data;
    const valorRedondeado = Math.round(venta * 100) / 100;

    const detalleCompra =
      compra !== undefined && compra !== null
        ? `Compra $${formatearNumeroAr(compra)} / `
        : '';
    const observaciones = `Dólar Oficial (DolarAPI · ${detalleCompra}Venta $${formatearNumeroAr(valorRedondeado)})`;

    const registro = await cuentasRepository.guardarTipoCambio({
      fecha: fechaHoy,
      valor: valorRedondeado,
      observaciones,
    });

    await cuentasRepository.actualizarConfiguracion({ tipoCambioUsd: valorRedondeado });

    logger.info(
      {
        fecha: fechaHoy,
        valor: valorRedondeado,
        compra: compra ?? null,
        venta: valorRedondeado,
        fechaActualizacionApi: fechaActualizacion ?? null,
        forzar,
      },
      'cotizacion del dolar oficial sincronizada desde DolarAPI',
    );

    return {
      estado: 'actualizado',
      fecha: fechaHoy,
      registro,
      compra: compra ?? null,
      venta: valorRedondeado,
      fechaActualizacionApi: fechaActualizacion ?? null,
    };
  },
};
