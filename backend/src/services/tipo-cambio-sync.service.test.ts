import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/env.js', () => ({
  env: {
    DOLAR_SYNC_ENABLED: true,
    DOLAR_API_URL: 'https://dolarapi.com/v1/dolares/oficial',
    DOLAR_SYNC_TZ: 'America/Argentina/Buenos_Aires',
    DOLAR_SYNC_HORA: 8,
  },
}));

vi.mock('../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const obtenerTipoCambioExacto = vi.fn();
const guardarTipoCambio = vi.fn();
const actualizarConfiguracion = vi.fn();

vi.mock('../repositories/cuentas.repository.js', () => ({
  cuentasRepository: {
    obtenerTipoCambioExacto: (...args: unknown[]) => obtenerTipoCambioExacto(...args),
    guardarTipoCambio: (...args: unknown[]) => guardarTipoCambio(...args),
    actualizarConfiguracion: (...args: unknown[]) => actualizarConfiguracion(...args),
  },
}));

import {
  debeSincronizarAlArranque,
  msHastaProximaEjecucion,
  partesEnZonaHoraria,
  tipoCambioSyncService,
} from './tipo-cambio-sync.service.js';

describe('tipo-cambio-sync.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calcula fecha y hora local en America/Argentina/Buenos_Aires', () => {
    // 2026-12-10T11:00:00Z = 08:00:00 ART (UTC-3)
    const partes = partesEnZonaHoraria(
      new Date('2026-12-10T11:00:00.000Z'),
      'America/Argentina/Buenos_Aires',
    );
    expect(partes).toMatchObject({
      fechaIso: '2026-12-10',
      hora: 8,
      minuto: 0,
      segundo: 0,
    });
  });

  it('calcula msHastaProximaEjecucion antes y despues de las 08:00 ART', () => {
    // 07:15:00 ART -> faltan 45 minutos para las 08:00 de hoy
    const antes = new Date('2026-12-10T10:15:00.000Z');
    expect(msHastaProximaEjecucion(antes, 8, 'America/Argentina/Buenos_Aires')).toBe(
      45 * 60 * 1000,
    );

    // 08:00:01 ART -> falta casi 24h (manana a las 08:00)
    const despues = new Date('2026-12-10T11:00:01.000Z');
    expect(msHastaProximaEjecucion(despues, 8, 'America/Argentina/Buenos_Aires')).toBe(
      24 * 60 * 60 * 1000 - 1000,
    );
  });

  it('solo sincroniza al arranque si ya son las 08:00 o mas en Argentina', () => {
    expect(
      debeSincronizarAlArranque(
        new Date('2026-12-10T10:59:59.000Z'), // 07:59:59 ART
        8,
        'America/Argentina/Buenos_Aires',
      ),
    ).toBe(false);

    expect(
      debeSincronizarAlArranque(
        new Date('2026-12-10T11:00:00.000Z'), // 08:00:00 ART
        8,
        'America/Argentina/Buenos_Aires',
      ),
    ).toBe(true);
  });

  it('omite la consulta si ya existe cotizacion cargada para hoy y forzar=false', async () => {
    const existente = {
      fecha: '2026-12-10',
      monedaOrigen: 'USD',
      monedaDestino: 'ARS',
      valor: 1210,
      observaciones: 'Manual',
      fechaActualizacion: '2026-12-10T12:00:00.000Z',
    };
    obtenerTipoCambioExacto.mockResolvedValueOnce(existente);
    const fetchMock = vi.fn();

    const res = await tipoCambioSyncService.sincronizarDolarOficialHoy({
      ahora: new Date('2026-12-10T11:05:00.000Z'),
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(res).toEqual({
      estado: 'ya_cargado',
      fecha: '2026-12-10',
      registro: existente,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(guardarTipoCambio).not.toHaveBeenCalled();
  });

  it('consulta DolarAPI y guarda la cotizacion oficial de hoy actualizando la referencia global', async () => {
    obtenerTipoCambioExacto.mockResolvedValueOnce(null);
    const guardado = {
      fecha: '2026-12-10',
      monedaOrigen: 'USD',
      monedaDestino: 'ARS',
      valor: 1235.5,
      observaciones: 'Dólar Oficial (DolarAPI · Compra $1.195,50 / Venta $1.235,50)',
      fechaActualizacion: '2026-12-10T11:00:02.000Z',
    };
    guardarTipoCambio.mockResolvedValueOnce(guardado);
    actualizarConfiguracion.mockResolvedValueOnce(undefined);

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        moneda: 'USD',
        casa: 'oficial',
        nombre: 'Oficial',
        compra: 1195.5,
        venta: 1235.5,
        fechaActualizacion: '2026-12-10T10:55:00.000Z',
      }),
    });

    const res = await tipoCambioSyncService.sincronizarDolarOficialHoy({
      ahora: new Date('2026-12-10T11:00:00.000Z'),
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(guardarTipoCambio).toHaveBeenCalledWith({
      fecha: '2026-12-10',
      valor: 1235.5,
      observaciones: expect.stringContaining('Dólar Oficial (DolarAPI'),
    });
    expect(actualizarConfiguracion).toHaveBeenCalledWith({ tipoCambioUsd: 1235.5 });
    expect(res.estado).toBe('actualizado');
    expect(res.venta).toBe(1235.5);
  });

  it('lanza error si DolarAPI responde con HTTP de error', async () => {
    obtenerTipoCambioExacto.mockResolvedValueOnce(null);
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({}),
    });

    await expect(
      tipoCambioSyncService.sincronizarDolarOficialHoy({
        ahora: new Date('2026-12-10T11:00:00.000Z'),
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/HTTP 503/);
  });
});
