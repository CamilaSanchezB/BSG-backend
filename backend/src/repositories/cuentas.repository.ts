/**
 * Repositorio del modulo de cuentas, cajas, categorias y movimientos financieros.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

export type TipoCaja = 'bancarizada' | 'efectivo' | 'usd';
export type MonedaCaja = 'ARS' | 'USD';
export type TipoCuenta = 'operativa' | 'personal_dueno' | 'proyecto' | 'otra';
export type AmbitoCategoria = 'ingreso' | 'egreso' | 'personal';
export type TipoMovimiento =
  | 'ingreso'
  | 'egreso'
  | 'retiro'
  | 'compra_usd'
  | 'extraccion'
  | 'deposito';
export type EstadoMovimiento = 'real' | 'previsto';

export interface ConfiguracionFinanciera {
  mesInicio: string;
  tipoCambioUsd: number;
  topeMonotributoAnual: number;
  fechaActualizacion: string;
}

export interface Caja {
  idCaja: string;
  codigo: string;
  nombre: string;
  tipo: TipoCaja;
  moneda: MonedaCaja;
  saldoInicial: number;
  descripcion: string | null;
  activa: boolean;
  orden: number;
  fechaActualizacion: string;
}

export interface CajaConSaldo extends Caja {
  saldoReal: number;
  saldoProyectado: number;
}

export interface Cuenta {
  idCuenta: string;
  codigo: string;
  nombre: string;
  tipo: TipoCuenta;
  esPersonal: boolean;
  descripcion: string | null;
  activa: boolean;
  orden: number;
  fechaActualizacion: string;
}

export interface CuentaConTotales extends Cuenta {
  ingresosReales: number;
  egresosReales: number;
  retirosReales: number;
  cantidadMovimientos: number;
}

export interface CategoriaMovimiento {
  idCategoria: string;
  nombre: string;
  ambito: AmbitoCategoria;
  activa: boolean;
  orden: number;
  fechaActualizacion: string;
}

export interface MovimientoFinanciero {
  idMovimiento: string;
  fecha: string;
  tipo: TipoMovimiento;
  estado: EstadoMovimiento;
  idCuenta: string | null;
  cuentaNombre: string | null;
  cuentaEsPersonal: boolean;
  idCaja: string;
  cajaNombre: string;
  cajaTipo: TipoCaja;
  cajaMoneda: MonedaCaja;
  idCajaDestino: string | null;
  cajaDestinoNombre: string | null;
  idCategoria: string | null;
  categoriaNombre: string | null;
  categoriaAmbito: AmbitoCategoria | null;
  idComprobante: string | null;
  comprobanteEtiqueta: string | null;
  comprobanteTotal: number | null;
  idPartner: string | null;
  partnerRazonSocial: string | null;
  contraparteLibre: string | null;
  descripcion: string;
  medioPago: string | null;
  montoArs: number;
  montoUsd: number | null;
  tcAplicado: number | null;
  facturado: boolean;
  numeroComprobanteExterno: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
}

export interface ComprobanteImputable {
  idComprobante: string;
  tipo: string;
  letra: string;
  moneda: MonedaCaja;
  puntoVenta: string;
  numero: string;
  fechaEmision: string;
  total: number;
  signo: 'suma' | 'resta' | 'neutro';
  idPartner: string;
  partnerRazonSocial: string;
  partnerClasificacion: 'cliente' | 'proveedor';
  montoImputado: number;
  pendiente: number;
  cantidadMovimientos: number;
}

export interface TipoCambioDiario {
  fecha: string;
  monedaOrigen: 'USD';
  monedaDestino: 'ARS';
  valor: number;
  observaciones: string | null;
  fechaActualizacion: string;
}

export interface FilaResumenMensualCrudo {
  mes: string;
  ingresos: number;
  egresos: number;
  retiros: number;
  ingresosPrevistos: number;
  egresosPrevistos: number;
  retirosPrevistos: number;
  compraUsdArs: number;
  compraUsdMonto: number;
  deltaBancarizadaReal: number;
  deltaEfectivoReal: number;
  deltaUsdReal: number;
  deltaBancarizadaPrevisto: number;
  deltaEfectivoPrevisto: number;
  deltaUsdPrevisto: number;
}

export interface FilaDesglose {
  id: string | null;
  nombre: string;
  total: number;
}

export interface FiltrosMovimientos {
  q?: string | undefined;
  tipo?: TipoMovimiento | undefined;
  estado?: EstadoMovimiento | undefined;
  idCuenta?: string | undefined;
  idCaja?: string | undefined;
  idCategoria?: string | undefined;
  idComprobante?: string | undefined;
  idPartner?: string | undefined;
  soloPersonales?: boolean | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  pagina: number;
  porPagina: number;
}

const num = (v: string | number | null | undefined): number => {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

const numNullable = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

const isoFecha = (v: Date | string): string => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};

const isoTimestamp = (v: Date | string): string =>
  v instanceof Date ? v.toISOString() : String(v);

function ejecutar<T extends Record<string, unknown>>(
  sql: string,
  params: unknown[],
  client?: PoolClient,
) {
  return client ? client.query<T>(sql, params) : query<T>(sql, params);
}

const SELECT_MOVIMIENTO = `
  SELECT
    m.id_movimiento,
    m.fecha,
    m.tipo,
    m.estado,
    m.id_cuenta,
    cu.nombre        AS cuenta_nombre,
    COALESCE(cu.es_personal, false) AS cuenta_es_personal,
    m.id_caja,
    ca.nombre        AS caja_nombre,
    ca.tipo          AS caja_tipo,
    ca.moneda        AS caja_moneda,
    m.id_caja_destino,
    cad.nombre       AS caja_destino_nombre,
    m.id_categoria,
    cat.nombre       AS categoria_nombre,
    cat.ambito       AS categoria_ambito,
    m.id_comprobante,
    CASE
      WHEN comp.id_comprobante IS NOT NULL
      THEN comp.tipo::text || ' ' || comp.letra::text || ' ' || comp.punto_venta || '-' || comp.numero
      ELSE NULL
    END              AS comprobante_etiqueta,
    comp.total       AS comprobante_total,
    m.id_partner,
    p.razon_social   AS partner_razon_social,
    m.contraparte_libre,
    m.descripcion,
    m.medio_pago,
    m.monto_ars,
    m.monto_usd,
    m.tc_aplicado,
    m.facturado,
    m.numero_comprobante_externo,
    m.fecha_creacion,
    m.fecha_actualizacion
  FROM movimientos_financieros m
  JOIN cajas ca                     ON ca.id_caja = m.id_caja
  LEFT JOIN cajas cad               ON cad.id_caja = m.id_caja_destino
  LEFT JOIN cuentas cu              ON cu.id_cuenta = m.id_cuenta
  LEFT JOIN categorias_movimiento cat ON cat.id_categoria = m.id_categoria
  LEFT JOIN comprobantes comp       ON comp.id_comprobante = m.id_comprobante
  LEFT JOIN partners p              ON p.id_partner = m.id_partner
`;

function mapearMovimiento(r: Record<string, unknown>): MovimientoFinanciero {
  return {
    idMovimiento: String(r.id_movimiento),
    fecha: isoFecha(r.fecha as Date | string),
    tipo: r.tipo as TipoMovimiento,
    estado: r.estado as EstadoMovimiento,
    idCuenta: r.id_cuenta ? String(r.id_cuenta) : null,
    cuentaNombre: r.cuenta_nombre ? String(r.cuenta_nombre) : null,
    cuentaEsPersonal: Boolean(r.cuenta_es_personal),
    idCaja: String(r.id_caja),
    cajaNombre: String(r.caja_nombre),
    cajaTipo: r.caja_tipo as TipoCaja,
    cajaMoneda: r.caja_moneda as MonedaCaja,
    idCajaDestino: r.id_caja_destino ? String(r.id_caja_destino) : null,
    cajaDestinoNombre: r.caja_destino_nombre ? String(r.caja_destino_nombre) : null,
    idCategoria: r.id_categoria ? String(r.id_categoria) : null,
    categoriaNombre: r.categoria_nombre ? String(r.categoria_nombre) : null,
    categoriaAmbito: (r.categoria_ambito as AmbitoCategoria | null) ?? null,
    idComprobante: r.id_comprobante ? String(r.id_comprobante) : null,
    comprobanteEtiqueta: r.comprobante_etiqueta ? String(r.comprobante_etiqueta) : null,
    comprobanteTotal: numNullable(r.comprobante_total as string | null),
    idPartner: r.id_partner ? String(r.id_partner) : null,
    partnerRazonSocial: r.partner_razon_social ? String(r.partner_razon_social) : null,
    contraparteLibre: r.contraparte_libre ? String(r.contraparte_libre) : null,
    descripcion: String(r.descripcion),
    medioPago: r.medio_pago ? String(r.medio_pago) : null,
    montoArs: num(r.monto_ars as string),
    montoUsd: numNullable(r.monto_usd as string | null),
    tcAplicado: numNullable(r.tc_aplicado as string | null),
    facturado: Boolean(r.facturado),
    numeroComprobanteExterno: r.numero_comprobante_externo
      ? String(r.numero_comprobante_externo)
      : null,
    fechaCreacion: isoTimestamp(r.fecha_creacion as Date | string),
    fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
  };
}

export const cuentasRepository = {
  // -------------------------------------------------------------------
  // Configuracion financiera
  // -------------------------------------------------------------------
  async obtenerConfiguracion(client?: PoolClient): Promise<ConfiguracionFinanciera> {
    const res = await ejecutar(
      `SELECT mes_inicio, tipo_cambio_usd, tope_monotributo_anual, fecha_actualizacion
         FROM configuracion_financiera
        WHERE id = 1`,
      [],
      client,
    );
    const fila = res.rows[0];
    if (!fila) {
      return {
        mesInicio: new Date().toISOString().slice(0, 7) + '-01',
        tipoCambioUsd: 1575,
        topeMonotributoAnual: 0,
        fechaActualizacion: new Date().toISOString(),
      };
    }
    return {
      mesInicio: isoFecha(fila.mes_inicio as Date | string),
      tipoCambioUsd: num(fila.tipo_cambio_usd as string),
      topeMonotributoAnual: num(fila.tope_monotributo_anual as string),
      fechaActualizacion: isoTimestamp(fila.fecha_actualizacion as Date | string),
    };
  },

  async actualizarConfiguracion(entrada: {
    mesInicio?: string | undefined;
    tipoCambioUsd?: number | undefined;
    topeMonotributoAnual?: number | undefined;
  }): Promise<ConfiguracionFinanciera> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (entrada.mesInicio !== undefined) {
      params.push(entrada.mesInicio);
      sets.push(`mes_inicio = date_trunc('month', $${params.length}::date)::date`);
    }
    if (entrada.tipoCambioUsd !== undefined) {
      params.push(entrada.tipoCambioUsd);
      sets.push(`tipo_cambio_usd = $${params.length}`);
    }
    if (entrada.topeMonotributoAnual !== undefined) {
      params.push(entrada.topeMonotributoAnual);
      sets.push(`tope_monotributo_anual = $${params.length}`);
    }

    if (sets.length > 0) {
      await query(
        `UPDATE configuracion_financiera
            SET ${sets.join(', ')}
          WHERE id = 1`,
        params,
      );
    }

    return this.obtenerConfiguracion();
  },

  // -------------------------------------------------------------------
  // Cajas
  // -------------------------------------------------------------------
  async listarCajasConSaldo(): Promise<CajaConSaldo[]> {
    const res = await query(
      `SELECT
         c.id_caja,
         c.codigo,
         c.nombre,
         c.tipo,
         c.moneda,
         c.saldo_inicial,
         c.descripcion,
         c.activa,
         c.orden,
         c.fecha_actualizacion,
         c.saldo_inicial + COALESCE(SUM(
           CASE WHEN m.estado = 'real' THEN
             CASE
               WHEN c.moneda = 'USD' THEN
                 CASE
                   WHEN m.id_caja = c.id_caja AND m.tipo = 'ingreso' THEN COALESCE(m.monto_usd, 0)
                   WHEN m.id_caja = c.id_caja AND m.tipo IN ('egreso', 'retiro') THEN -COALESCE(m.monto_usd, 0)
                   WHEN m.id_caja_destino = c.id_caja AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0)
                   ELSE 0
                 END
               ELSE
                 CASE
                   WHEN m.id_caja = c.id_caja AND m.tipo = 'ingreso' THEN m.monto_ars
                   WHEN m.id_caja = c.id_caja AND m.tipo IN ('egreso', 'retiro', 'compra_usd', 'extraccion', 'deposito') THEN -m.monto_ars
                   WHEN m.id_caja_destino = c.id_caja AND m.tipo IN ('extraccion', 'deposito') THEN m.monto_ars
                   ELSE 0
                 END
             END
           ELSE 0 END
         ), 0) AS saldo_real,
         c.saldo_inicial + COALESCE(SUM(
           CASE
             WHEN c.moneda = 'USD' THEN
               CASE
                 WHEN m.id_caja = c.id_caja AND m.tipo = 'ingreso' THEN COALESCE(m.monto_usd, 0)
                 WHEN m.id_caja = c.id_caja AND m.tipo IN ('egreso', 'retiro') THEN -COALESCE(m.monto_usd, 0)
                 WHEN m.id_caja_destino = c.id_caja AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0)
                 ELSE 0
               END
             ELSE
               CASE
                 WHEN m.id_caja = c.id_caja AND m.tipo = 'ingreso' THEN m.monto_ars
                 WHEN m.id_caja = c.id_caja AND m.tipo IN ('egreso', 'retiro', 'compra_usd', 'extraccion', 'deposito') THEN -m.monto_ars
                 WHEN m.id_caja_destino = c.id_caja AND m.tipo IN ('extraccion', 'deposito') THEN m.monto_ars
                 ELSE 0
               END
           END
         ), 0) AS saldo_proyectado
       FROM cajas c
       LEFT JOIN movimientos_financieros m
              ON m.id_caja = c.id_caja OR m.id_caja_destino = c.id_caja
       GROUP BY c.id_caja
       ORDER BY c.orden ASC, c.nombre ASC`,
    );

    return res.rows.map((r) => ({
      idCaja: String(r.id_caja),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCaja,
      moneda: r.moneda as MonedaCaja,
      saldoInicial: num(r.saldo_inicial as string),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
      saldoReal: num(r.saldo_real as string),
      saldoProyectado: num(r.saldo_proyectado as string),
    }));
  },

  async obtenerCajaPorId(idCaja: string, client?: PoolClient): Promise<Caja | null> {
    const res = await ejecutar(
      `SELECT id_caja, codigo, nombre, tipo, moneda, saldo_inicial, descripcion,
              activa, orden, fecha_actualizacion
         FROM cajas
        WHERE id_caja = $1`,
      [idCaja],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idCaja: String(r.id_caja),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCaja,
      moneda: r.moneda as MonedaCaja,
      saldoInicial: num(r.saldo_inicial as string),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async actualizarCaja(
    idCaja: string,
    entrada: {
      nombre?: string | undefined;
      descripcion?: string | null | undefined;
      saldoInicial?: number | undefined;
      activa?: boolean | undefined;
    },
  ): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (entrada.nombre !== undefined) {
      params.push(entrada.nombre);
      sets.push(`nombre = $${params.length}`);
    }
    if (entrada.descripcion !== undefined) {
      params.push(entrada.descripcion);
      sets.push(`descripcion = $${params.length}`);
    }
    if (entrada.saldoInicial !== undefined) {
      params.push(entrada.saldoInicial);
      sets.push(`saldo_inicial = $${params.length}`);
    }
    if (entrada.activa !== undefined) {
      params.push(entrada.activa);
      sets.push(`activa = $${params.length}`);
    }
    if (sets.length === 0) return true;

    params.push(idCaja);
    const res = await query(
      `UPDATE cajas SET ${sets.join(', ')} WHERE id_caja = $${params.length}`,
      params,
    );
    return (res.rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Cuentas de imputacion
  // -------------------------------------------------------------------
  async listarCuentasConTotales(soloActivas: boolean): Promise<CuentaConTotales[]> {
    const res = await query(
      `SELECT
         cu.id_cuenta,
         cu.codigo,
         cu.nombre,
         cu.tipo,
         cu.es_personal,
         cu.descripcion,
         cu.activa,
         cu.orden,
         cu.fecha_actualizacion,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'ingreso' THEN m.monto_ars ELSE 0 END), 0) AS ingresos_reales,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'egreso'  THEN m.monto_ars ELSE 0 END), 0) AS egresos_reales,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'retiro'  THEN m.monto_ars ELSE 0 END), 0) AS retiros_reales,
         COUNT(m.id_movimiento)::int AS cantidad_movimientos
       FROM cuentas cu
       LEFT JOIN movimientos_financieros m ON m.id_cuenta = cu.id_cuenta
       WHERE ($1::boolean = false OR cu.activa = true)
       GROUP BY cu.id_cuenta
       ORDER BY cu.orden ASC, cu.nombre ASC`,
      [soloActivas],
    );

    return res.rows.map((r) => ({
      idCuenta: String(r.id_cuenta),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCuenta,
      esPersonal: Boolean(r.es_personal),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
      ingresosReales: num(r.ingresos_reales as string),
      egresosReales: num(r.egresos_reales as string),
      retirosReales: num(r.retiros_reales as string),
      cantidadMovimientos: Number(r.cantidad_movimientos),
    }));
  },

  async obtenerCuentaPorId(idCuenta: string, client?: PoolClient): Promise<Cuenta | null> {
    const res = await ejecutar(
      `SELECT id_cuenta, codigo, nombre, tipo, es_personal, descripcion,
              activa, orden, fecha_actualizacion
         FROM cuentas
        WHERE id_cuenta = $1`,
      [idCuenta],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idCuenta: String(r.id_cuenta),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCuenta,
      esPersonal: Boolean(r.es_personal),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async cuentaNombreTomado(nombre: string, excluirId?: string): Promise<boolean> {
    const res = await query(
      `SELECT 1 FROM cuentas
        WHERE lower(nombre) = lower($1)
          AND ($2::uuid IS NULL OR id_cuenta <> $2::uuid)
        LIMIT 1`,
      [nombre, excluirId ?? null],
    );
    return (res.rowCount ?? 0) > 0;
  },

  async crearCuenta(entrada: {
    codigo: string;
    nombre: string;
    tipo: TipoCuenta;
    esPersonal: boolean;
    descripcion: string | null;
    orden: number;
  }): Promise<string> {
    const res = await query<{ id_cuenta: string }>(
      `INSERT INTO cuentas (codigo, nombre, tipo, es_personal, descripcion, orden)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id_cuenta`,
      [
        entrada.codigo,
        entrada.nombre,
        entrada.tipo,
        entrada.esPersonal,
        entrada.descripcion,
        entrada.orden,
      ],
    );
    return res.rows[0]!.id_cuenta;
  },

  async actualizarCuenta(
    idCuenta: string,
    entrada: {
      nombre?: string | undefined;
      tipo?: TipoCuenta | undefined;
      esPersonal?: boolean | undefined;
      descripcion?: string | null | undefined;
      activa?: boolean | undefined;
      orden?: number | undefined;
    },
  ): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (entrada.nombre !== undefined) {
      params.push(entrada.nombre);
      sets.push(`nombre = $${params.length}`);
    }
    if (entrada.tipo !== undefined) {
      params.push(entrada.tipo);
      sets.push(`tipo = $${params.length}`);
    }
    if (entrada.esPersonal !== undefined) {
      params.push(entrada.esPersonal);
      sets.push(`es_personal = $${params.length}`);
    }
    if (entrada.descripcion !== undefined) {
      params.push(entrada.descripcion);
      sets.push(`descripcion = $${params.length}`);
    }
    if (entrada.activa !== undefined) {
      params.push(entrada.activa);
      sets.push(`activa = $${params.length}`);
    }
    if (entrada.orden !== undefined) {
      params.push(entrada.orden);
      sets.push(`orden = $${params.length}`);
    }
    if (sets.length === 0) return true;

    params.push(idCuenta);
    const res = await query(
      `UPDATE cuentas SET ${sets.join(', ')} WHERE id_cuenta = $${params.length}`,
      params,
    );
    return (res.rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Categorias
  // -------------------------------------------------------------------
  async listarCategorias(
    ambito?: AmbitoCategoria,
    soloActivas = false,
  ): Promise<CategoriaMovimiento[]> {
    const res = await query(
      `SELECT id_categoria, nombre, ambito, activa, orden, fecha_actualizacion
         FROM categorias_movimiento
        WHERE ($1::varchar IS NULL OR ambito = $1)
          AND ($2::boolean = false OR activa = true)
        ORDER BY ambito ASC, orden ASC, nombre ASC`,
      [ambito ?? null, soloActivas],
    );
    return res.rows.map((r) => ({
      idCategoria: String(r.id_categoria),
      nombre: String(r.nombre),
      ambito: r.ambito as AmbitoCategoria,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    }));
  },

  async obtenerCategoriaPorId(
    idCategoria: string,
    client?: PoolClient,
  ): Promise<CategoriaMovimiento | null> {
    const res = await ejecutar(
      `SELECT id_categoria, nombre, ambito, activa, orden, fecha_actualizacion
         FROM categorias_movimiento
        WHERE id_categoria = $1`,
      [idCategoria],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idCategoria: String(r.id_categoria),
      nombre: String(r.nombre),
      ambito: r.ambito as AmbitoCategoria,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async categoriaNombreTomado(
    ambito: AmbitoCategoria,
    nombre: string,
    excluirId?: string,
  ): Promise<boolean> {
    const res = await query(
      `SELECT 1 FROM categorias_movimiento
        WHERE ambito = $1
          AND lower(nombre) = lower($2)
          AND ($3::uuid IS NULL OR id_categoria <> $3::uuid)
        LIMIT 1`,
      [ambito, nombre, excluirId ?? null],
    );
    return (res.rowCount ?? 0) > 0;
  },

  async crearCategoria(entrada: {
    nombre: string;
    ambito: AmbitoCategoria;
    orden: number;
  }): Promise<string> {
    const res = await query<{ id_categoria: string }>(
      `INSERT INTO categorias_movimiento (nombre, ambito, orden)
       VALUES ($1, $2, $3)
       RETURNING id_categoria`,
      [entrada.nombre, entrada.ambito, entrada.orden],
    );
    return res.rows[0]!.id_categoria;
  },

  async actualizarCategoria(
    idCategoria: string,
    entrada: {
      nombre?: string | undefined;
      activa?: boolean | undefined;
      orden?: number | undefined;
    },
  ): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (entrada.nombre !== undefined) {
      params.push(entrada.nombre);
      sets.push(`nombre = $${params.length}`);
    }
    if (entrada.activa !== undefined) {
      params.push(entrada.activa);
      sets.push(`activa = $${params.length}`);
    }
    if (entrada.orden !== undefined) {
      params.push(entrada.orden);
      sets.push(`orden = $${params.length}`);
    }
    if (sets.length === 0) return true;

    params.push(idCategoria);
    const res = await query(
      `UPDATE categorias_movimiento SET ${sets.join(', ')} WHERE id_categoria = $${params.length}`,
      params,
    );
    return (res.rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Movimientos financieros
  // -------------------------------------------------------------------
  async listarMovimientos(
    filtros: FiltrosMovimientos,
  ): Promise<{ items: MovimientoFinanciero[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filtros.q) {
      params.push(`%${filtros.q}%`);
      const i = params.length;
      where.push(
        `(m.descripcion ILIKE $${i} OR COALESCE(m.contraparte_libre, '') ILIKE $${i} OR COALESCE(p.razon_social, '') ILIKE $${i} OR COALESCE(m.numero_comprobante_externo, '') ILIKE $${i} OR COALESCE(cat.nombre, '') ILIKE $${i})`,
      );
    }
    if (filtros.tipo) {
      params.push(filtros.tipo);
      where.push(`m.tipo = $${params.length}`);
    }
    if (filtros.estado) {
      params.push(filtros.estado);
      where.push(`m.estado = $${params.length}`);
    }
    if (filtros.idCuenta) {
      params.push(filtros.idCuenta);
      where.push(`m.id_cuenta = $${params.length}`);
    }
    if (filtros.idCaja) {
      params.push(filtros.idCaja);
      where.push(`(m.id_caja = $${params.length} OR m.id_caja_destino = $${params.length})`);
    }
    if (filtros.idCategoria) {
      params.push(filtros.idCategoria);
      where.push(`m.id_categoria = $${params.length}`);
    }
    if (filtros.idComprobante) {
      params.push(filtros.idComprobante);
      where.push(`m.id_comprobante = $${params.length}`);
    }
    if (filtros.idPartner) {
      params.push(filtros.idPartner);
      where.push(`m.id_partner = $${params.length}`);
    }
    if (filtros.soloPersonales !== undefined) {
      params.push(filtros.soloPersonales);
      where.push(`COALESCE(cu.es_personal, false) = $${params.length}`);
    }
    if (filtros.desde) {
      params.push(filtros.desde);
      where.push(`m.fecha >= $${params.length}::date`);
    }
    if (filtros.hasta) {
      params.push(filtros.hasta);
      where.push(`m.fecha <= $${params.length}::date`);
    }

    const clausulaWhere = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
         FROM movimientos_financieros m
         LEFT JOIN cuentas cu ON cu.id_cuenta = m.id_cuenta
         LEFT JOIN categorias_movimiento cat ON cat.id_categoria = m.id_categoria
         LEFT JOIN partners p ON p.id_partner = m.id_partner
         ${clausulaWhere}`,
      params,
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (filtros.pagina - 1) * filtros.porPagina;
    params.push(filtros.porPagina, offset);

    const rowsRes = await query(
      `${SELECT_MOVIMIENTO}
       ${clausulaWhere}
       ORDER BY m.fecha DESC, m.fecha_creacion DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      items: rowsRes.rows.map(mapearMovimiento),
      total,
    };
  },

  async obtenerMovimientoPorId(
    idMovimiento: string,
    client?: PoolClient,
  ): Promise<MovimientoFinanciero | null> {
    const res = await ejecutar(
      `${SELECT_MOVIMIENTO} WHERE m.id_movimiento = $1`,
      [idMovimiento],
      client,
    );
    const fila = res.rows[0];
    return fila ? mapearMovimiento(fila) : null;
  },

  async crearMovimiento(
    entrada: {
      fecha: string;
      tipo: TipoMovimiento;
      estado: EstadoMovimiento;
      idCuenta: string | null;
      idCaja: string;
      idCajaDestino: string | null;
      idCategoria: string | null;
      idComprobante: string | null;
      idPartner: string | null;
      contraparteLibre: string | null;
      descripcion: string;
      medioPago: string | null;
      montoArs: number;
      montoUsd: number | null;
      tcAplicado: number | null;
      facturado: boolean;
      numeroComprobanteExterno: string | null;
      creadoPor: string;
    },
    client?: PoolClient,
  ): Promise<string> {
    const res = await ejecutar<{ id_movimiento: string }>(
      `INSERT INTO movimientos_financieros (
         fecha, tipo, estado, id_cuenta, id_caja, id_caja_destino,
         id_categoria, id_comprobante, id_partner, contraparte_libre,
         descripcion, medio_pago, monto_ars, monto_usd, tc_aplicado,
         facturado, numero_comprobante_externo, creado_por
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10,
         $11, $12, $13, $14, $15,
         $16, $17, $18
       )
       RETURNING id_movimiento`,
      [
        entrada.fecha,
        entrada.tipo,
        entrada.estado,
        entrada.idCuenta,
        entrada.idCaja,
        entrada.idCajaDestino,
        entrada.idCategoria,
        entrada.idComprobante,
        entrada.idPartner,
        entrada.contraparteLibre,
        entrada.descripcion,
        entrada.medioPago,
        entrada.montoArs,
        entrada.montoUsd,
        entrada.tcAplicado,
        entrada.facturado,
        entrada.numeroComprobanteExterno,
        entrada.creadoPor,
      ],
      client,
    );
    return res.rows[0]!.id_movimiento;
  },

  async actualizarMovimiento(
    idMovimiento: string,
    entrada: {
      fecha: string;
      tipo: TipoMovimiento;
      estado: EstadoMovimiento;
      idCuenta: string | null;
      idCaja: string;
      idCajaDestino: string | null;
      idCategoria: string | null;
      idComprobante: string | null;
      idPartner: string | null;
      contraparteLibre: string | null;
      descripcion: string;
      medioPago: string | null;
      montoArs: number;
      montoUsd: number | null;
      tcAplicado: number | null;
      facturado: boolean;
      numeroComprobanteExterno: string | null;
    },
    client?: PoolClient,
  ): Promise<boolean> {
    const res = await ejecutar(
      `UPDATE movimientos_financieros
          SET fecha = $1,
              tipo = $2,
              estado = $3,
              id_cuenta = $4,
              id_caja = $5,
              id_caja_destino = $6,
              id_categoria = $7,
              id_comprobante = $8,
              id_partner = $9,
              contraparte_libre = $10,
              descripcion = $11,
              medio_pago = $12,
              monto_ars = $13,
              monto_usd = $14,
              tc_aplicado = $15,
              facturado = $16,
              numero_comprobante_externo = $17
        WHERE id_movimiento = $18`,
      [
        entrada.fecha,
        entrada.tipo,
        entrada.estado,
        entrada.idCuenta,
        entrada.idCaja,
        entrada.idCajaDestino,
        entrada.idCategoria,
        entrada.idComprobante,
        entrada.idPartner,
        entrada.contraparteLibre,
        entrada.descripcion,
        entrada.medioPago,
        entrada.montoArs,
        entrada.montoUsd,
        entrada.tcAplicado,
        entrada.facturado,
        entrada.numeroComprobanteExterno,
        idMovimiento,
      ],
      client,
    );
    return (res.rowCount ?? 0) > 0;
  },

  async eliminarMovimiento(idMovimiento: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM movimientos_financieros WHERE id_movimiento = $1`,
      [idMovimiento],
    );
    return (res.rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Comprobantes imputables (relacion comprobantes <-> movimientos)
  // -------------------------------------------------------------------
  async obtenerComprobanteBasico(
    idComprobante: string,
    client?: PoolClient,
  ): Promise<{
    idComprobante: string;
    idPartner: string;
    tipo: string;
    letra: string;
    moneda: MonedaCaja;
    puntoVenta: string;
    numero: string;
    total: number;
  } | null> {
    const res = await ejecutar(
      `SELECT id_comprobante, id_partner, tipo::text, letra::text, moneda,
              punto_venta, numero, total
         FROM comprobantes
        WHERE id_comprobante = $1`,
      [idComprobante],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idComprobante: String(r.id_comprobante),
      idPartner: String(r.id_partner),
      tipo: String(r.tipo),
      letra: String(r.letra),
      moneda: (r.moneda === 'USD' ? 'USD' : 'ARS') as MonedaCaja,
      puntoVenta: String(r.punto_venta),
      numero: String(r.numero),
      total: num(r.total as string),
    };
  },

  async existePartner(idPartner: string, client?: PoolClient): Promise<boolean> {
    const res = await ejecutar(
      `SELECT 1 FROM partners WHERE id_partner = $1 LIMIT 1`,
      [idPartner],
      client,
    );
    return (res.rowCount ?? 0) > 0;
  },

  async listarComprobantesImputables(filtros: {
    q?: string | undefined;
    soloPendientes: boolean;
    porPagina: number;
  }): Promise<ComprobanteImputable[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filtros.q) {
      params.push(`%${filtros.q}%`);
      const i = params.length;
      where.push(
        `(p.razon_social ILIKE $${i} OR c.numero ILIKE $${i} OR c.tipo::text ILIKE $${i})`,
      );
    }

    const clausulaWhere = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const having = filtros.soloPendientes
      ? `HAVING GREATEST(c.total - COALESCE(SUM(m.monto_ars), 0), 0) > 0`
      : '';

    params.push(filtros.porPagina);

    const res = await query(
      `SELECT
         c.id_comprobante,
         c.tipo::text         AS tipo,
         c.letra::text        AS letra,
         c.moneda             AS moneda,
         c.punto_venta,
         c.numero,
         c.fecha_emision,
         c.total,
         COALESCE(tc.signo::text, 'neutro') AS signo,
         c.id_partner,
         p.razon_social       AS partner_razon_social,
         p.clasificacion::text AS partner_clasificacion,
         COALESCE(SUM(m.monto_ars), 0) AS monto_imputado,
         GREATEST(c.total - COALESCE(SUM(m.monto_ars), 0), 0) AS pendiente,
         COUNT(m.id_movimiento)::int AS cantidad_movimientos
       FROM comprobantes c
       JOIN partners p ON p.id_partner = c.id_partner
       LEFT JOIN tipos_comprobantes tc ON tc.tipo = c.tipo
       LEFT JOIN movimientos_financieros m ON m.id_comprobante = c.id_comprobante
       ${clausulaWhere}
       GROUP BY c.id_comprobante, tc.signo, p.razon_social, p.clasificacion
       ${having}
       ORDER BY c.fecha_emision DESC, c.fecha_creacion DESC
       LIMIT $${params.length}`,
      params,
    );

    return res.rows.map((r) => ({
      idComprobante: String(r.id_comprobante),
      tipo: String(r.tipo),
      letra: String(r.letra),
      moneda: (r.moneda === 'USD' ? 'USD' : 'ARS') as MonedaCaja,
      puntoVenta: String(r.punto_venta),
      numero: String(r.numero),
      fechaEmision: isoFecha(r.fecha_emision as Date | string),
      total: num(r.total as string),
      signo: r.signo as 'suma' | 'resta' | 'neutro',
      idPartner: String(r.id_partner),
      partnerRazonSocial: String(r.partner_razon_social),
      partnerClasificacion: r.partner_clasificacion as 'cliente' | 'proveedor',
      montoImputado: num(r.monto_imputado as string),
      pendiente: num(r.pendiente as string),
      cantidadMovimientos: Number(r.cantidad_movimientos),
    }));
  },

  // -------------------------------------------------------------------
  // Agregaciones para Resumen (12 meses, categorias, clientes, monotributo)
  // -------------------------------------------------------------------
  async obtenerResumenMensual(
    mesInicio: string,
  ): Promise<{
    previos: {
      deltaBancarizadaReal: number;
      deltaEfectivoReal: number;
      deltaUsdReal: number;
    };
    meses: FilaResumenMensualCrudo[];
    ultimoMovimiento: string | null;
  }> {
    const previosRes = await query(
      `SELECT
         COALESCE(SUM(CASE
           WHEN ca.tipo = 'bancarizada' AND m.tipo = 'ingreso' THEN m.monto_ars
           WHEN ca.tipo = 'bancarizada' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
           WHEN cad.tipo = 'bancarizada' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
           ELSE 0 END), 0) AS delta_bancarizada_real,
         COALESCE(SUM(CASE
           WHEN ca.tipo = 'efectivo' AND m.tipo = 'ingreso' THEN m.monto_ars
           WHEN ca.tipo = 'efectivo' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
           WHEN cad.tipo = 'efectivo' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
           ELSE 0 END), 0) AS delta_efectivo_real,
         COALESCE(SUM(CASE
           WHEN ca.tipo = 'usd' AND m.tipo = 'ingreso' THEN COALESCE(m.monto_usd, 0)
           WHEN ca.tipo = 'usd' AND m.tipo IN ('egreso','retiro') THEN -COALESCE(m.monto_usd, 0)
           WHEN cad.tipo = 'usd' AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0)
           ELSE 0 END), 0) AS delta_usd_real
       FROM movimientos_financieros m
       JOIN cajas ca ON ca.id_caja = m.id_caja
       LEFT JOIN cajas cad ON cad.id_caja = m.id_caja_destino
       WHERE m.estado = 'real'
         AND m.fecha < date_trunc('month', $1::date)::date`,
      [mesInicio],
    );

    const mesesRes = await query(
      `WITH meses AS (
         SELECT generate_series(
           date_trunc('month', $1::date)::date,
           (date_trunc('month', $1::date) + interval '11 months')::date,
           interval '1 month'
         )::date AS mes
       )
       SELECT
         to_char(ms.mes, 'YYYY-MM-DD') AS mes,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'ingreso' THEN m.monto_ars ELSE 0 END), 0) AS ingresos,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'egreso'  THEN m.monto_ars ELSE 0 END), 0) AS egresos,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'retiro'  THEN m.monto_ars ELSE 0 END), 0) AS retiros,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' AND m.tipo = 'ingreso' THEN m.monto_ars ELSE 0 END), 0) AS ingresos_previstos,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' AND m.tipo = 'egreso'  THEN m.monto_ars ELSE 0 END), 0) AS egresos_previstos,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' AND m.tipo = 'retiro'  THEN m.monto_ars ELSE 0 END), 0) AS retiros_previstos,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'compra_usd' THEN m.monto_ars ELSE 0 END), 0) AS compra_usd_ars,
         COALESCE(SUM(CASE WHEN m.estado = 'real' AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0) ELSE 0 END), 0) AS compra_usd_monto,
         COALESCE(SUM(CASE WHEN m.estado = 'real' THEN
           CASE
             WHEN ca.tipo = 'bancarizada' AND m.tipo = 'ingreso' THEN m.monto_ars
             WHEN ca.tipo = 'bancarizada' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
             WHEN cad.tipo = 'bancarizada' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
             ELSE 0 END
         ELSE 0 END), 0) AS delta_bancarizada_real,
         COALESCE(SUM(CASE WHEN m.estado = 'real' THEN
           CASE
             WHEN ca.tipo = 'efectivo' AND m.tipo = 'ingreso' THEN m.monto_ars
             WHEN ca.tipo = 'efectivo' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
             WHEN cad.tipo = 'efectivo' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
             ELSE 0 END
         ELSE 0 END), 0) AS delta_efectivo_real,
         COALESCE(SUM(CASE WHEN m.estado = 'real' THEN
           CASE
             WHEN ca.tipo = 'usd' AND m.tipo = 'ingreso' THEN COALESCE(m.monto_usd, 0)
             WHEN ca.tipo = 'usd' AND m.tipo IN ('egreso','retiro') THEN -COALESCE(m.monto_usd, 0)
             WHEN cad.tipo = 'usd' AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0)
             ELSE 0 END
         ELSE 0 END), 0) AS delta_usd_real,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' THEN
           CASE
             WHEN ca.tipo = 'bancarizada' AND m.tipo = 'ingreso' THEN m.monto_ars
             WHEN ca.tipo = 'bancarizada' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
             WHEN cad.tipo = 'bancarizada' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
             ELSE 0 END
         ELSE 0 END), 0) AS delta_bancarizada_previsto,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' THEN
           CASE
             WHEN ca.tipo = 'efectivo' AND m.tipo = 'ingreso' THEN m.monto_ars
             WHEN ca.tipo = 'efectivo' AND m.tipo IN ('egreso','retiro','compra_usd','extraccion','deposito') THEN -m.monto_ars
             WHEN cad.tipo = 'efectivo' AND m.tipo IN ('extraccion','deposito') THEN m.monto_ars
             ELSE 0 END
         ELSE 0 END), 0) AS delta_efectivo_previsto,
         COALESCE(SUM(CASE WHEN m.estado = 'previsto' THEN
           CASE
             WHEN ca.tipo = 'usd' AND m.tipo = 'ingreso' THEN COALESCE(m.monto_usd, 0)
             WHEN ca.tipo = 'usd' AND m.tipo IN ('egreso','retiro') THEN -COALESCE(m.monto_usd, 0)
             WHEN cad.tipo = 'usd' AND m.tipo = 'compra_usd' THEN COALESCE(m.monto_usd, 0)
             ELSE 0 END
         ELSE 0 END), 0) AS delta_usd_previsto
       FROM meses ms
       LEFT JOIN movimientos_financieros m
              ON date_trunc('month', m.fecha)::date = ms.mes
       LEFT JOIN cajas ca ON ca.id_caja = m.id_caja
       LEFT JOIN cajas cad ON cad.id_caja = m.id_caja_destino
       GROUP BY ms.mes
       ORDER BY ms.mes ASC`,
      [mesInicio],
    );

    const ultRes = await query<{ max_fecha: Date | string | null }>(
      `SELECT MAX(fecha) AS max_fecha FROM movimientos_financieros`,
    );

    const prev = previosRes.rows[0];
    return {
      previos: {
        deltaBancarizadaReal: num(prev?.delta_bancarizada_real as string | undefined),
        deltaEfectivoReal: num(prev?.delta_efectivo_real as string | undefined),
        deltaUsdReal: num(prev?.delta_usd_real as string | undefined),
      },
      meses: mesesRes.rows.map((r) => ({
        mes: String(r.mes),
        ingresos: num(r.ingresos as string),
        egresos: num(r.egresos as string),
        retiros: num(r.retiros as string),
        ingresosPrevistos: num(r.ingresos_previstos as string),
        egresosPrevistos: num(r.egresos_previstos as string),
        retirosPrevistos: num(r.retiros_previstos as string),
        compraUsdArs: num(r.compra_usd_ars as string),
        compraUsdMonto: num(r.compra_usd_monto as string),
        deltaBancarizadaReal: num(r.delta_bancarizada_real as string),
        deltaEfectivoReal: num(r.delta_efectivo_real as string),
        deltaUsdReal: num(r.delta_usd_real as string),
        deltaBancarizadaPrevisto: num(r.delta_bancarizada_previsto as string),
        deltaEfectivoPrevisto: num(r.delta_efectivo_previsto as string),
        deltaUsdPrevisto: num(r.delta_usd_previsto as string),
      })),
      ultimoMovimiento: ultRes.rows[0]?.max_fecha
        ? isoFecha(ultRes.rows[0].max_fecha)
        : null,
    };
  },

  async obtenerFacturadoUltimos12Meses(): Promise<number> {
    const res = await query<{ total: string }>(
      `SELECT COALESCE(SUM(monto_ars), 0) AS total
         FROM movimientos_financieros
        WHERE tipo = 'ingreso'
          AND estado = 'real'
          AND facturado = true
          AND fecha > (current_date - interval '12 months')::date
          AND fecha <= current_date`,
    );
    return num(res.rows[0]?.total);
  },

  async obtenerDesglosePorCategoria(
    tipo: 'ingreso' | 'egreso' | 'retiro',
    mesInicio: string,
  ): Promise<FilaDesglose[]> {
    const res = await query(
      `SELECT
         cat.id_categoria AS id,
         COALESCE(cat.nombre, 'Sin categoría') AS nombre,
         COALESCE(SUM(m.monto_ars), 0) AS total
       FROM movimientos_financieros m
       LEFT JOIN categorias_movimiento cat ON cat.id_categoria = m.id_categoria
       WHERE m.estado = 'real'
         AND m.tipo = $1
         AND m.fecha >= date_trunc('month', $2::date)::date
         AND m.fecha < (date_trunc('month', $2::date) + interval '12 months')::date
       GROUP BY cat.id_categoria, cat.nombre
       ORDER BY total DESC, nombre ASC`,
      [tipo, mesInicio],
    );
    return res.rows.map((r) => ({
      id: r.id ? String(r.id) : null,
      nombre: String(r.nombre),
      total: num(r.total as string),
    }));
  },

  async obtenerDesglosePorCliente(mesInicio: string): Promise<FilaDesglose[]> {
    const res = await query(
      `SELECT
         p.id_partner AS id,
         COALESCE(p.razon_social, NULLIF(m.contraparte_libre, ''), 'Sin cliente asignado') AS nombre,
         COALESCE(SUM(m.monto_ars), 0) AS total
       FROM movimientos_financieros m
       LEFT JOIN partners p ON p.id_partner = m.id_partner
       WHERE m.estado = 'real'
         AND m.tipo = 'ingreso'
         AND m.fecha >= date_trunc('month', $1::date)::date
         AND m.fecha < (date_trunc('month', $1::date) + interval '12 months')::date
       GROUP BY p.id_partner, p.razon_social, NULLIF(m.contraparte_libre, '')
       ORDER BY total DESC, nombre ASC`,
      [mesInicio],
    );
    return res.rows.map((r) => ({
      id: r.id ? String(r.id) : null,
      nombre: String(r.nombre),
      total: num(r.total as string),
    }));
  },

  // -------------------------------------------------------------------
  // Calendario de tipo de cambio (USD -> ARS)
  // -------------------------------------------------------------------
  async listarTiposCambio(filtros: {
    desde?: string | undefined;
    hasta?: string | undefined;
  }): Promise<TipoCambioDiario[]> {
    const res = await query(
      `SELECT fecha, moneda_origen, moneda_destino, valor, observaciones, fecha_actualizacion
         FROM tipos_cambio
        WHERE moneda_origen = 'USD'
          AND moneda_destino = 'ARS'
          AND ($1::date IS NULL OR fecha >= $1::date)
          AND ($2::date IS NULL OR fecha <= $2::date)
        ORDER BY fecha ASC`,
      [filtros.desde ?? null, filtros.hasta ?? null],
    );
    return res.rows.map((r) => ({
      fecha: isoFecha(r.fecha as Date | string),
      monedaOrigen: 'USD',
      monedaDestino: 'ARS',
      valor: num(r.valor as string),
      observaciones: r.observaciones ? String(r.observaciones) : null,
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    }));
  },

  async obtenerTipoCambioExacto(
    fecha: string,
    client?: PoolClient,
  ): Promise<TipoCambioDiario | null> {
    const res = await ejecutar(
      `SELECT fecha, moneda_origen, moneda_destino, valor, observaciones, fecha_actualizacion
         FROM tipos_cambio
        WHERE moneda_origen = 'USD'
          AND moneda_destino = 'ARS'
          AND fecha = $1::date
        LIMIT 1`,
      [fecha],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      fecha: isoFecha(r.fecha as Date | string),
      monedaOrigen: 'USD',
      monedaDestino: 'ARS',
      valor: num(r.valor as string),
      observaciones: r.observaciones ? String(r.observaciones) : null,
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async obtenerTipoCambioParaFecha(
    fecha: string,
    client?: PoolClient,
  ): Promise<number | null> {
    const res = await ejecutar<{ valor: string }>(
      `SELECT valor
         FROM tipos_cambio
        WHERE moneda_origen = 'USD'
          AND moneda_destino = 'ARS'
          AND fecha <= $1::date
        ORDER BY fecha DESC
        LIMIT 1`,
      [fecha],
      client,
    );
    return res.rows[0] ? num(res.rows[0].valor) : null;
  },

  async guardarTipoCambio(entrada: {
    fecha: string;
    valor: number;
    observaciones: string | null;
  }): Promise<TipoCambioDiario> {
    const res = await query(
      `INSERT INTO tipos_cambio (fecha, moneda_origen, moneda_destino, valor, observaciones)
       VALUES ($1::date, 'USD', 'ARS', $2, $3)
       ON CONFLICT (fecha, moneda_origen, moneda_destino)
       DO UPDATE SET valor = EXCLUDED.valor, observaciones = EXCLUDED.observaciones
       RETURNING fecha, moneda_origen, moneda_destino, valor, observaciones, fecha_actualizacion`,
      [entrada.fecha, entrada.valor, entrada.observaciones],
    );
    const r = res.rows[0]!;
    return {
      fecha: isoFecha(r.fecha as Date | string),
      monedaOrigen: 'USD',
      monedaDestino: 'ARS',
      valor: num(r.valor as string),
      observaciones: r.observaciones ? String(r.observaciones) : null,
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async eliminarTipoCambio(fecha: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM tipos_cambio
        WHERE fecha = $1::date
          AND moneda_origen = 'USD'
          AND moneda_destino = 'ARS'`,
      [fecha],
    );
    return (res.rowCount ?? 0) > 0;
  },

  async obtenerCuentaDefault(client?: PoolClient): Promise<Cuenta | null> {
    const res = await ejecutar(
      `SELECT id_cuenta, codigo, nombre, tipo, es_personal, descripcion,
              activa, orden, fecha_actualizacion
         FROM cuentas
        WHERE activa = true
        ORDER BY (codigo = 'basalto') DESC, es_personal ASC, orden ASC
        LIMIT 1`,
      [],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idCuenta: String(r.id_cuenta),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCuenta,
      esPersonal: Boolean(r.es_personal),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async obtenerCajaDefaultParaMoneda(
    moneda: MonedaCaja,
    client?: PoolClient,
  ): Promise<Caja | null> {
    const codigoPreferido = moneda === 'USD' ? 'caja_usd' : 'bancarizada_ars';
    const res = await ejecutar(
      `SELECT id_caja, codigo, nombre, tipo, moneda, saldo_inicial, descripcion,
              activa, orden, fecha_actualizacion
         FROM cajas
        WHERE activa = true
        ORDER BY (codigo = $1) DESC, (moneda = $2) DESC, orden ASC
        LIMIT 1`,
      [codigoPreferido, moneda],
      client,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      idCaja: String(r.id_caja),
      codigo: String(r.codigo),
      nombre: String(r.nombre),
      tipo: r.tipo as TipoCaja,
      moneda: r.moneda as MonedaCaja,
      saldoInicial: num(r.saldo_inicial as string),
      descripcion: r.descripcion ? String(r.descripcion) : null,
      activa: Boolean(r.activa),
      orden: Number(r.orden),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion as Date | string),
    };
  },

  async existeMovimientoDeComprobante(
    idComprobante: string,
    client?: PoolClient,
  ): Promise<boolean> {
    const res = await ejecutar(
      `SELECT 1 FROM movimientos_financieros WHERE id_comprobante = $1 LIMIT 1`,
      [idComprobante],
      client,
    );
    return (res.rowCount ?? 0) > 0;
  },
};
