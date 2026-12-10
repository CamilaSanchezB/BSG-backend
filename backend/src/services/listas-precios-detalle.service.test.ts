import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  altaMasivaRenglonesBody,
  crearListaBody,
  guardarRenglonBody,
} from '../schemas/listas-precios.schema.js';
import { listasPreciosDetalleService } from './listas-precios-detalle.service.js';
import { listasPreciosService } from './listas-precios.service.js';
import { listasPreciosRepository } from '../repositories/listas-precios.repository.js';
import { listasPreciosDetalleRepository } from '../repositories/listas-precios-detalle.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

vi.mock('../config/db.js', () => ({
  withTransaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn({})),
  query: vi.fn(),
}));

vi.mock('../utils/audit.js', () => ({
  auditar: vi.fn(),
}));

import type { UsuarioAutenticado } from '../types/auth.js';

const ACTOR: UsuarioAutenticado = {
  idUsuario: '00000000-0000-4000-8000-000000000001',
  email: 'admin@basalto.local',
  nombre: 'Admin',
  roles: ['admin'],
  permisos: [],
  idAgente: null,
  vinculosCliente: [],
  partnersHabilitados: [],
};

const CTX = { ip: '127.0.0.1', requestId: 'req-test' };
const ID_LISTA = '11111111-1111-4111-8111-111111111111';
const ID_BASE = '22222222-2222-4222-8222-222222222222';
const ID_PROD_COMPRA = '33333333-3333-4333-8333-333333333333';
const ID_PROD_VENTA = '44444444-4444-4444-8444-444444444444';

function listaBaseMock(overrides: Partial<Awaited<ReturnType<typeof listasPreciosRepository.obtenerPorId>>> = {}) {
  return {
    idListaPrecio: ID_LISTA,
    codigo: 'CLI1',
    descripcion: 'Lista clientes',
    clasificacion: 'cliente',
    activo: true,
    valorUm: 1200,
    valorUmEfectivo: 1200,
    valorUmHeredadoDe: null,
    cantidadProductos: 0,
    cantidadProductosResueltos: 0,
    cantidadHijas: 0,
    listaBase: null,
    fechaCreacion: '2026-12-09T00:00:00.000Z',
    fechaActualizacion: '2026-12-09T00:00:00.000Z',
    ...overrides,
  };
}

describe('schemas de listas de precios (cabecera y detalle)', () => {
  it('permite crear lista raiz con valorUm (sin idListaBase)', () => {
    const res = crearListaBody.safeParse({
      codigo: 'BASE',
      descripcion: 'Lista Base',
      clasificacion: 'cliente',
      valorUm: 1200,
    });
    expect(res.success).toBe(true);
  });

  it('rechaza campos cruzados en la union discriminada de renglones', () => {
    expect(
      guardarRenglonBody.safeParse({
        tipoPrecio: 'estatico',
        precio: 100,
        cantidadUm: 5,
      }).success,
    ).toBe(false);

    expect(
      guardarRenglonBody.safeParse({
        tipoPrecio: 'unidad_monetaria',
        cantidadUm: 2.5,
        precio: 100,
      }).success,
    ).toBe(false);

    expect(
      guardarRenglonBody.safeParse({
        tipoPrecio: 'estatico',
        precio: 100.123,
      }).success,
    ).toBe(false);

    expect(
      altaMasivaRenglonesBody.safeParse({
        items: [
          { idProducto: ID_PROD_VENTA, tipoPrecio: 'unidad_monetaria', cantidadUm: 1.2345 },
        ],
      }).success,
    ).toBe(true);
  });
});

describe('reglas de negocio del detalle de listas de precios', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rechaza productos que no son de venta en una lista de cliente', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId').mockResolvedValue(
      listaBaseMock({ clasificacion: 'cliente' }),
    );
    vi.spyOn(listasPreciosDetalleRepository, 'atributosDeProductos').mockResolvedValue([
      { idProducto: ID_PROD_COMPRA, codigo: 'INS-1', activo: true, compra: true, venta: false },
    ]);

    await expect(
      listasPreciosDetalleService.guardar(
        ACTOR,
        ID_LISTA,
        { idProducto: ID_PROD_COMPRA, tipoPrecio: 'estatico', precio: 500 },
        CTX,
      ),
    ).rejects.toThrow(BadRequestError);
  });

  it('rechaza productos que no son de compra en una lista de proveedor', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId').mockResolvedValue(
      listaBaseMock({ clasificacion: 'proveedor' }),
    );
    vi.spyOn(listasPreciosDetalleRepository, 'atributosDeProductos').mockResolvedValue([
      { idProducto: ID_PROD_VENTA, codigo: 'VTA-1', activo: true, compra: false, venta: true },
    ]);

    await expect(
      listasPreciosDetalleService.guardar(
        ACTOR,
        ID_LISTA,
        { idProducto: ID_PROD_VENTA, tipoPrecio: 'estatico', precio: 500 },
        CTX,
      ),
    ).rejects.toThrow(BadRequestError);
  });

  it('rechaza renglones unidad_monetaria si la lista no resuelve valorUmEfectivo', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId').mockResolvedValue(
      listaBaseMock({ valorUm: null, valorUmEfectivo: null }),
    );
    vi.spyOn(listasPreciosDetalleRepository, 'atributosDeProductos').mockResolvedValue([
      { idProducto: ID_PROD_VENTA, codigo: 'VTA-1', activo: true, compra: false, venta: true },
    ]);

    await expect(
      listasPreciosDetalleService.guardar(
        ACTOR,
        ID_LISTA,
        { idProducto: ID_PROD_VENTA, tipoPrecio: 'unidad_monetaria', cantidadUm: 2 },
        CTX,
      ),
    ).rejects.toThrow(BadRequestError);
  });

  it('impide quitar valorUm (null) si hay renglones unidad_monetaria que dependen de el', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId').mockResolvedValue(
      listaBaseMock({ valorUm: 1200, valorUmEfectivo: 1200, listaBase: null }),
    );
    vi.spyOn(listasPreciosDetalleRepository, 'renglonesUmQueDependenDe').mockResolvedValue(3);

    await expect(
      listasPreciosService.actualizar(ACTOR, ID_LISTA, { valorUm: null }, CTX),
    ).rejects.toThrow(ConflictError);
  });

  it('permite quitar valorUm (null) en hija si su base si tiene valorUm', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId')
      .mockResolvedValueOnce(
        listaBaseMock({
          valorUm: 1500,
          valorUmEfectivo: 1500,
          listaBase: { idListaPrecio: ID_BASE, codigo: 'BASE' },
        }),
      )
      .mockResolvedValueOnce(
        listaBaseMock({
          valorUm: null,
          valorUmEfectivo: 1200,
          valorUmHeredadoDe: { idListaPrecio: ID_BASE, codigo: 'BASE' },
          listaBase: { idListaPrecio: ID_BASE, codigo: 'BASE' },
        }),
      );
    vi.spyOn(listasPreciosDetalleRepository, 'resolverValorUm').mockResolvedValue({
      valorUm: 1200,
      heredadoDe: null,
    });
    vi.spyOn(listasPreciosRepository, 'actualizar').mockResolvedValue(true);

    const res = await listasPreciosService.actualizar(ACTOR, ID_LISTA, { valorUm: null }, CTX);
    expect(res.valorUm).toBeNull();
    expect(res.valorUmEfectivo).toBe(1200);
  });

  it('da 404 al intentar borrar un renglon que solo es heredado', async () => {
    vi.spyOn(listasPreciosRepository, 'obtenerPorId').mockResolvedValue(listaBaseMock());
    vi.spyOn(listasPreciosDetalleRepository, 'obtenerRenglon').mockResolvedValue({
      idProducto: ID_PROD_VENTA,
      codigo: 'VTA-1',
      descripcion: 'Prod venta',
      productoActivo: true,
      unidadMedida: { idUnidad: ID_BASE, codigo: 'UN', descripcion: 'Unidad', simbolo: 'u' },
      tipoPrecio: 'estatico',
      precio: 1000,
      cantidadUm: null,
      precioResuelto: 1000,
      heredado: true,
      listaOrigen: { idListaPrecio: ID_BASE, codigo: 'BASE' },
      fechaActualizacion: '2026-12-09T00:00:00.000Z',
    });
    vi.spyOn(listasPreciosDetalleRepository, 'borrarRenglon').mockResolvedValue(false);

    await expect(
      listasPreciosDetalleService.borrar(ACTOR, ID_LISTA, ID_PROD_VENTA, CTX),
    ).rejects.toThrow(NotFoundError);
  });
});
