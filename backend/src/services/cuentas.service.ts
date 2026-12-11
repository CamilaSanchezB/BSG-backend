/**
 * Servicio del modulo de cuentas, cajas e imputacion de gastos.
 */
import { withTransaction } from '../config/db.js';
import {
  cuentasRepository,
  type AmbitoCategoria,
  type CajaConSaldo,
  type CategoriaMovimiento,
  type ComprobanteImputable,
  type ConfiguracionFinanciera,
  type CuentaConTotales,
  type EstadoMovimiento,
  type FilaDesglose,
  type FiltrosMovimientos,
  type MovimientoFinanciero,
  type TipoCuenta,
  type TipoMovimiento,
} from '../repositories/cuentas.repository.js';
import type { UsuarioAutenticado } from '../types/auth.js';
import { auditar } from '../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

const TIPOS_TRANSFERENCIA = new Set<TipoMovimiento>([
  'compra_usd',
  'extraccion',
  'deposito',
]);

const COMPROBANTES_FISCALES = new Set(['FC', 'FCE', 'ND', 'NC', 'NCE']);

function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

function generarCodigo(nombre: string): string {
  const base = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  const sufijo = Math.random().toString(36).slice(2, 6);
  return `${base || 'cuenta'}_${sufijo}`;
}

function conPorcentaje(filas: FilaDesglose[]) {
  const total = filas.reduce((acc, f) => acc + f.total, 0);
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    total: redondear2(f.total),
    porcentaje: total > 0 ? redondear2((f.total / total) * 100) : 0,
  }));
}

interface EntradaMovimiento {
  fecha: string;
  tipo: TipoMovimiento;
  estado: EstadoMovimiento;
  idCuenta?: string | null | undefined;
  idCaja: string;
  idCajaDestino?: string | null | undefined;
  idCategoria?: string | null | undefined;
  idComprobante?: string | null | undefined;
  idPartner?: string | null | undefined;
  contraparteLibre?: string | null | undefined;
  descripcion: string;
  medioPago?: string | null | undefined;
  montoArs?: number | undefined;
  montoUsd?: number | null | undefined;
  tcAplicado?: number | null | undefined;
  facturado?: boolean | undefined;
  numeroComprobanteExterno?: string | null | undefined;
}

export const cuentasService = {
  // -------------------------------------------------------------------
  // Resumen financiero (dashboard 12 meses + saldos de cajas + monotributo)
  // -------------------------------------------------------------------
  async obtenerResumen(mesInicioParam?: string) {
    const config = await cuentasRepository.obtenerConfiguracion();
    const mesInicio = mesInicioParam ?? config.mesInicio;

    const [
      cajas,
      cuentas,
      mensualCrudo,
      facturado12m,
      porCatEgreso,
      porCatIngreso,
      porCatPersonal,
      porCliente,
    ] = await Promise.all([
      cuentasRepository.listarCajasConSaldo(),
      cuentasRepository.listarCuentasConTotales(false),
      cuentasRepository.obtenerResumenMensual(mesInicio),
      cuentasRepository.obtenerFacturadoUltimos12Meses(),
      cuentasRepository.obtenerDesglosePorCategoria('egreso', mesInicio),
      cuentasRepository.obtenerDesglosePorCategoria('ingreso', mesInicio),
      cuentasRepository.obtenerDesglosePorCategoria('retiro', mesInicio),
      cuentasRepository.obtenerDesglosePorCliente(mesInicio),
    ]);

    const tc = config.tipoCambioUsd;

    const cajasEnriquecidas = cajas.map((c) => ({
      ...c,
      saldoReal: redondear2(c.saldoReal),
      saldoProyectado: redondear2(c.saldoProyectado),
      saldoRealArs: redondear2(c.moneda === 'USD' ? c.saldoReal * tc : c.saldoReal),
      saldoProyectadoArs: redondear2(
        c.moneda === 'USD' ? c.saldoProyectado * tc : c.saldoProyectado,
      ),
    }));

    const inicialBancarizada = cajas
      .filter((c) => c.tipo === 'bancarizada')
      .reduce((acc, c) => acc + c.saldoInicial, 0);
    const inicialEfectivo = cajas
      .filter((c) => c.tipo === 'efectivo')
      .reduce((acc, c) => acc + c.saldoInicial, 0);
    const inicialUsd = cajas
      .filter((c) => c.tipo === 'usd')
      .reduce((acc, c) => acc + c.saldoInicial, 0);

    let acumBancarizada = inicialBancarizada + mensualCrudo.previos.deltaBancarizadaReal;
    let acumEfectivo = inicialEfectivo + mensualCrudo.previos.deltaEfectivoReal;
    let acumUsd = inicialUsd + mensualCrudo.previos.deltaUsdReal;
    let acumPrevArs = 0;
    let acumPrevUsd = 0;

    const mensual = mensualCrudo.meses.map((m) => {
      acumBancarizada += m.deltaBancarizadaReal;
      acumEfectivo += m.deltaEfectivoReal;
      acumUsd += m.deltaUsdReal;
      acumPrevArs += m.deltaBancarizadaPrevisto + m.deltaEfectivoPrevisto;
      acumPrevUsd += m.deltaUsdPrevisto;

      const ganancia = m.ingresos - m.egresos;
      const margenPct = m.ingresos > 0 ? redondear2((ganancia / m.ingresos) * 100) : 0;
      const saldoArsReal = acumBancarizada + acumEfectivo;

      return {
        mes: m.mes,
        ingresos: redondear2(m.ingresos),
        egresos: redondear2(m.egresos),
        ganancia: redondear2(ganancia),
        margenPct,
        retiros: redondear2(m.retiros),
        ingresosPrevistos: redondear2(m.ingresosPrevistos),
        egresosPrevistos: redondear2(m.egresosPrevistos),
        retirosPrevistos: redondear2(m.retirosPrevistos),
        compraUsdArs: redondear2(m.compraUsdArs),
        compraUsdMonto: redondear2(m.compraUsdMonto),
        saldoBancarizadaArs: redondear2(acumBancarizada),
        saldoEfectivoArs: redondear2(acumEfectivo),
        saldoCajaUsd: redondear2(acumUsd),
        saldoArsProyectado: redondear2(saldoArsReal + acumPrevArs),
        saldoUsdProyectado: redondear2(acumUsd + acumPrevUsd),
      };
    });

    const ingresos12m = redondear2(mensual.reduce((a, m) => a + m.ingresos, 0));
    const egresos12m = redondear2(mensual.reduce((a, m) => a + m.egresos, 0));
    const ganancia12m = redondear2(ingresos12m - egresos12m);
    const margenPct = ingresos12m > 0 ? redondear2((ganancia12m / ingresos12m) * 100) : 0;
    const retiros12m = redondear2(mensual.reduce((a, m) => a + m.retiros, 0));

    const cajaBancarizadaArs = redondear2(
      cajasEnriquecidas
        .filter((c) => c.tipo === 'bancarizada')
        .reduce((a, c) => a + c.saldoReal, 0),
    );
    const cajaEfectivoArs = redondear2(
      cajasEnriquecidas
        .filter((c) => c.tipo === 'efectivo')
        .reduce((a, c) => a + c.saldoReal, 0),
    );
    const cajaUsd = redondear2(
      cajasEnriquecidas
        .filter((c) => c.tipo === 'usd')
        .reduce((a, c) => a + c.saldoReal, 0),
    );
    const cajaUsdEnArs = redondear2(cajaUsd * tc);
    const cajaTotalArs = redondear2(cajaBancarizadaArs + cajaEfectivoArs + cajaUsdEnArs);
    const cajaTotalProyectadaArs = redondear2(
      cajasEnriquecidas.reduce((a, c) => a + c.saldoProyectadoArs, 0),
    );

    const tope = config.topeMonotributoAnual;
    const monotributo = {
      facturado12m: redondear2(facturado12m),
      topeAnual: redondear2(tope),
      porcentajeUsado: tope > 0 ? redondear2((facturado12m / tope) * 100) : null,
      margenDisponible: tope > 0 ? redondear2(tope - facturado12m) : null,
    };

    return {
      ultimoMovimiento: mensualCrudo.ultimoMovimiento,
      configuracion: config,
      cajas: cajasEnriquecidas,
      totales: {
        ingresos12m,
        egresos12m,
        ganancia12m,
        margenPct,
        retiros12m,
        cajaBancarizadaArs,
        cajaEfectivoArs,
        cajaUsd,
        cajaUsdEnArs,
        cajaTotalArs,
        cajaTotalProyectadaArs,
      },
      monotributo,
      mensual,
      porCategoriaEgreso: conPorcentaje(porCatEgreso),
      porCategoriaIngreso: conPorcentaje(porCatIngreso),
      porCategoriaPersonal: conPorcentaje(porCatPersonal),
      porCliente: conPorcentaje(porCliente),
      porCuenta: cuentas,
    };
  },

  // -------------------------------------------------------------------
  // Configuracion financiera
  // -------------------------------------------------------------------
  async obtenerConfiguracion(): Promise<ConfiguracionFinanciera> {
    return cuentasRepository.obtenerConfiguracion();
  },

  async actualizarConfiguracion(
    actor: UsuarioAutenticado,
    entrada: {
      mesInicio?: string | undefined;
      tipoCambioUsd?: number | undefined;
      topeMonotributoAnual?: number | undefined;
    },
    contexto: Contexto,
  ): Promise<ConfiguracionFinanciera> {
    const actualizada = await cuentasRepository.actualizarConfiguracion(entrada);
    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'configuracion_financiera',
      idEntidad: '1',
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: entrada,
    });
    return actualizada;
  },

  // -------------------------------------------------------------------
  // Cajas
  // -------------------------------------------------------------------
  async listarCajas(): Promise<{ items: CajaConSaldo[] }> {
    return { items: await cuentasRepository.listarCajasConSaldo() };
  },

  async actualizarCaja(
    actor: UsuarioAutenticado,
    idCaja: string,
    entrada: {
      nombre?: string | undefined;
      descripcion?: string | null | undefined;
      saldoInicial?: number | undefined;
      activa?: boolean | undefined;
    },
    contexto: Contexto,
  ): Promise<CajaConSaldo> {
    const existente = await cuentasRepository.obtenerCajaPorId(idCaja);
    if (!existente) throw new NotFoundError('Caja no encontrada');

    await cuentasRepository.actualizarCaja(idCaja, entrada);
    const cajas = await cuentasRepository.listarCajasConSaldo();
    const actualizada = cajas.find((c) => c.idCaja === idCaja);
    if (!actualizada) throw new NotFoundError('Caja no encontrada');

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'cajas',
      idEntidad: idCaja,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: actualizada.nombre, saldoInicial: actualizada.saldoInicial },
    });

    return actualizada;
  },

  // -------------------------------------------------------------------
  // Cuentas de imputacion
  // -------------------------------------------------------------------
  async listarCuentas(soloActivas: boolean): Promise<{ items: CuentaConTotales[] }> {
    return { items: await cuentasRepository.listarCuentasConTotales(soloActivas) };
  },

  async crearCuenta(
    actor: UsuarioAutenticado,
    entrada: {
      nombre: string;
      tipo: TipoCuenta;
      esPersonal: boolean;
      descripcion?: string | null | undefined;
      orden: number;
    },
    contexto: Contexto,
  ): Promise<CuentaConTotales> {
    if (await cuentasRepository.cuentaNombreTomado(entrada.nombre)) {
      throw new ConflictError(`Ya existe una cuenta con el nombre "${entrada.nombre}"`);
    }

    const esPersonal = entrada.esPersonal || entrada.tipo === 'personal_dueno';
    const tipo: TipoCuenta = esPersonal ? 'personal_dueno' : entrada.tipo;

    const idCuenta = await cuentasRepository.crearCuenta({
      codigo: generarCodigo(entrada.nombre),
      nombre: entrada.nombre,
      tipo,
      esPersonal,
      descripcion: entrada.descripcion ?? null,
      orden: entrada.orden,
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'cuentas',
      idEntidad: idCuenta,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: entrada.nombre, tipo, esPersonal },
    });

    const lista = await cuentasRepository.listarCuentasConTotales(false);
    return lista.find((c) => c.idCuenta === idCuenta)!;
  },

  async actualizarCuenta(
    actor: UsuarioAutenticado,
    idCuenta: string,
    entrada: {
      nombre?: string | undefined;
      tipo?: TipoCuenta | undefined;
      esPersonal?: boolean | undefined;
      descripcion?: string | null | undefined;
      activa?: boolean | undefined;
      orden?: number | undefined;
    },
    contexto: Contexto,
  ): Promise<CuentaConTotales> {
    const antes = await cuentasRepository.obtenerCuentaPorId(idCuenta);
    if (!antes) throw new NotFoundError('Cuenta no encontrada');

    if (
      entrada.nombre !== undefined &&
      entrada.nombre.toLowerCase() !== antes.nombre.toLowerCase()
    ) {
      if (await cuentasRepository.cuentaNombreTomado(entrada.nombre, idCuenta)) {
        throw new ConflictError(`Ya existe una cuenta con el nombre "${entrada.nombre}"`);
      }
    }

    await cuentasRepository.actualizarCuenta(idCuenta, entrada);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'cuentas',
      idEntidad: idCuenta,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: entrada.nombre ?? antes.nombre },
    });

    const lista = await cuentasRepository.listarCuentasConTotales(false);
    return lista.find((c) => c.idCuenta === idCuenta)!;
  },

  // -------------------------------------------------------------------
  // Categorias
  // -------------------------------------------------------------------
  async listarCategorias(
    ambito?: AmbitoCategoria,
    soloActivas = false,
  ): Promise<{ items: CategoriaMovimiento[] }> {
    return { items: await cuentasRepository.listarCategorias(ambito, soloActivas) };
  },

  async crearCategoria(
    actor: UsuarioAutenticado,
    entrada: { nombre: string; ambito: AmbitoCategoria; orden: number },
    contexto: Contexto,
  ): Promise<CategoriaMovimiento> {
    if (await cuentasRepository.categoriaNombreTomado(entrada.ambito, entrada.nombre)) {
      throw new ConflictError(
        `Ya existe la categoría "${entrada.nombre}" en el ámbito ${entrada.ambito}`,
      );
    }

    const idCategoria = await cuentasRepository.crearCategoria(entrada);

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'categorias_movimiento',
      idEntidad: idCategoria,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: entrada.nombre, ambito: entrada.ambito },
    });

    return (await cuentasRepository.obtenerCategoriaPorId(idCategoria))!;
  },

  async actualizarCategoria(
    actor: UsuarioAutenticado,
    idCategoria: string,
    entrada: {
      nombre?: string | undefined;
      activa?: boolean | undefined;
      orden?: number | undefined;
    },
    contexto: Contexto,
  ): Promise<CategoriaMovimiento> {
    const antes = await cuentasRepository.obtenerCategoriaPorId(idCategoria);
    if (!antes) throw new NotFoundError('Categoría no encontrada');

    if (
      entrada.nombre !== undefined &&
      entrada.nombre.toLowerCase() !== antes.nombre.toLowerCase()
    ) {
      if (await cuentasRepository.categoriaNombreTomado(antes.ambito, entrada.nombre, idCategoria)) {
        throw new ConflictError(
          `Ya existe la categoría "${entrada.nombre}" en el ámbito ${antes.ambito}`,
        );
      }
    }

    await cuentasRepository.actualizarCategoria(idCategoria, entrada);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'categorias_movimiento',
      idEntidad: idCategoria,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: entrada.nombre ?? antes.nombre },
    });

    return (await cuentasRepository.obtenerCategoriaPorId(idCategoria))!;
  },

  // -------------------------------------------------------------------
  // Movimientos e imputacion de comprobantes / gastos libres
  // -------------------------------------------------------------------
  async listarMovimientos(filtros: FiltrosMovimientos) {
    const { items, total } = await cuentasRepository.listarMovimientos(filtros);
    const totalPaginas = Math.max(1, Math.ceil(total / filtros.porPagina));
    return {
      items,
      paginacion: {
        pagina: filtros.pagina,
        porPagina: filtros.porPagina,
        total,
        totalPaginas,
      },
    };
  },

  async obtenerMovimiento(idMovimiento: string): Promise<MovimientoFinanciero> {
    const mov = await cuentasRepository.obtenerMovimientoPorId(idMovimiento);
    if (!mov) throw new NotFoundError('Movimiento no encontrado');
    return mov;
  },

  async listarComprobantesImputables(filtros: {
    q?: string | undefined;
    soloPendientes: boolean;
    porPagina: number;
  }): Promise<{ items: ComprobanteImputable[] }> {
    return { items: await cuentasRepository.listarComprobantesImputables(filtros) };
  },

  async crearMovimiento(
    actor: UsuarioAutenticado,
    entrada: EntradaMovimiento,
    contexto: Contexto,
  ): Promise<MovimientoFinanciero> {
    const idMovimiento = await withTransaction(async (client) => {
      const normalizado = await validarYNormalizarMovimiento(entrada, client);
      return cuentasRepository.crearMovimiento(
        {
          ...normalizado,
          creadoPor: actor.idUsuario,
        },
        client,
      );
    });

    const creado = (await cuentasRepository.obtenerMovimientoPorId(idMovimiento))!;

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'movimientos_financieros',
      idEntidad: idMovimiento,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        tipo: creado.tipo,
        estado: creado.estado,
        montoArs: creado.montoArs,
        idCuenta: creado.idCuenta,
        idComprobante: creado.idComprobante,
      },
    });

    return creado;
  },

  async actualizarMovimiento(
    actor: UsuarioAutenticado,
    idMovimiento: string,
    parcial: { [K in keyof EntradaMovimiento]?: EntradaMovimiento[K] | undefined },
    contexto: Contexto,
  ): Promise<MovimientoFinanciero> {
    const antes = await cuentasRepository.obtenerMovimientoPorId(idMovimiento);
    if (!antes) throw new NotFoundError('Movimiento no encontrado');

    const combinado: EntradaMovimiento = {
      fecha: parcial.fecha ?? antes.fecha,
      tipo: parcial.tipo ?? antes.tipo,
      estado: parcial.estado ?? antes.estado,
      idCuenta: parcial.idCuenta !== undefined ? parcial.idCuenta : antes.idCuenta,
      idCaja: parcial.idCaja ?? antes.idCaja,
      idCajaDestino:
        parcial.idCajaDestino !== undefined ? parcial.idCajaDestino : antes.idCajaDestino,
      idCategoria:
        parcial.idCategoria !== undefined ? parcial.idCategoria : antes.idCategoria,
      idComprobante:
        parcial.idComprobante !== undefined ? parcial.idComprobante : antes.idComprobante,
      idPartner: parcial.idPartner !== undefined ? parcial.idPartner : antes.idPartner,
      contraparteLibre:
        parcial.contraparteLibre !== undefined
          ? parcial.contraparteLibre
          : antes.contraparteLibre,
      descripcion: parcial.descripcion ?? antes.descripcion,
      medioPago: parcial.medioPago !== undefined ? parcial.medioPago : antes.medioPago,
      montoArs: parcial.montoArs !== undefined ? parcial.montoArs : antes.montoArs,
      montoUsd: parcial.montoUsd !== undefined ? parcial.montoUsd : antes.montoUsd,
      tcAplicado: parcial.tcAplicado !== undefined ? parcial.tcAplicado : antes.tcAplicado,
      facturado: parcial.facturado !== undefined ? parcial.facturado : antes.facturado,
      numeroComprobanteExterno:
        parcial.numeroComprobanteExterno !== undefined
          ? parcial.numeroComprobanteExterno
          : antes.numeroComprobanteExterno,
    };

    await withTransaction(async (client) => {
      const normalizado = await validarYNormalizarMovimiento(combinado, client);
      await cuentasRepository.actualizarMovimiento(idMovimiento, normalizado, client);
    });

    const actualizado = (await cuentasRepository.obtenerMovimientoPorId(idMovimiento))!;

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'movimientos_financieros',
      idEntidad: idMovimiento,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        estadoDesde: antes.estado,
        estadoHacia: actualizado.estado,
        montoArs: actualizado.montoArs,
      },
    });

    return actualizado;
  },

  async eliminarMovimiento(
    actor: UsuarioAutenticado,
    idMovimiento: string,
    contexto: Contexto,
  ): Promise<void> {
    const antes = await cuentasRepository.obtenerMovimientoPorId(idMovimiento);
    if (!antes) throw new NotFoundError('Movimiento no encontrado');

    await cuentasRepository.eliminarMovimiento(idMovimiento);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'movimientos_financieros',
      idEntidad: idMovimiento,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        tipo: antes.tipo,
        descripcion: antes.descripcion,
        montoArs: antes.montoArs,
      },
    });
  },

  // -------------------------------------------------------------------
  // Calendario de tipo de cambio
  // -------------------------------------------------------------------
  async listarTiposCambio(filtros: {
    desde?: string | undefined;
    hasta?: string | undefined;
  }) {
    const [items, config] = await Promise.all([
      cuentasRepository.listarTiposCambio(filtros),
      cuentasRepository.obtenerConfiguracion(),
    ]);
    const hoy = new Date().toISOString().slice(0, 10);
    const vigenteCalendario = await cuentasRepository.obtenerTipoCambioParaFecha(hoy);
    return {
      items,
      vigente: vigenteCalendario ?? config.tipoCambioUsd,
      referenciaGlobal: config.tipoCambioUsd,
    };
  },

  async guardarTipoCambio(
    actor: UsuarioAutenticado,
    fecha: string,
    entrada: {
      valor: number;
      observaciones?: string | null | undefined;
      actualizarReferencia: boolean;
    },
    contexto: Contexto,
  ) {
    const guardado = await cuentasRepository.guardarTipoCambio({
      fecha,
      valor: entrada.valor,
      observaciones: entrada.observaciones ?? null,
    });

    if (entrada.actualizarReferencia) {
      await cuentasRepository.actualizarConfiguracion({ tipoCambioUsd: entrada.valor });
    }

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_cambio',
      idEntidad: fecha,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        fecha,
        valor: entrada.valor,
        actualizarReferencia: entrada.actualizarReferencia,
      },
    });

    return guardado;
  },

  async eliminarTipoCambio(
    actor: UsuarioAutenticado,
    fecha: string,
    contexto: Contexto,
  ): Promise<void> {
    const eliminado = await cuentasRepository.eliminarTipoCambio(fecha);
    if (!eliminado) {
      throw new NotFoundError('No existe un tipo de cambio cargado para esa fecha');
    }

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_cambio',
      idEntidad: fecha,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { fecha },
    });
  },
};

async function validarYNormalizarMovimiento(
  entrada: EntradaMovimiento,
  client: import('pg').PoolClient,
) {
  const caja = await cuentasRepository.obtenerCajaPorId(entrada.idCaja, client);
  if (!caja) {
    throw new BadRequestError('La caja indicada no existe', [
      { campo: 'idCaja', codigo: 'invalido', problema: 'la caja no existe' },
    ]);
  }

  const config = await cuentasRepository.obtenerConfiguracion(client);
  const tcFecha =
    (await cuentasRepository.obtenerTipoCambioParaFecha(entrada.fecha, client)) ??
    config.tipoCambioUsd;
  let tipo = entrada.tipo;
  let idCuenta: string | null = entrada.idCuenta ?? null;
  let idCajaDestino: string | null = entrada.idCajaDestino ?? null;
  let idCategoria: string | null = entrada.idCategoria ?? null;
  let idComprobante: string | null = entrada.idComprobante ?? null;
  let idPartner: string | null = entrada.idPartner ?? null;
  let facturado = entrada.facturado ?? false;

  if (TIPOS_TRANSFERENCIA.has(tipo)) {
    if (!idCajaDestino) {
      throw new BadRequestError('Seleccioná la caja destino para el pase entre cajas', [
        { campo: 'idCajaDestino', codigo: 'requerido', problema: 'caja destino requerida' },
      ]);
    }
    if (idCajaDestino === caja.idCaja) {
      throw new BadRequestError('La caja destino debe ser distinta de la caja origen', [
        { campo: 'idCajaDestino', codigo: 'invalido', problema: 'misma caja origen y destino' },
      ]);
    }
    const cajaDest = await cuentasRepository.obtenerCajaPorId(idCajaDestino, client);
    if (!cajaDest) {
      throw new BadRequestError('La caja destino no existe', [
        { campo: 'idCajaDestino', codigo: 'invalido', problema: 'caja destino inexistente' },
      ]);
    }

    if (tipo === 'compra_usd') {
      if (caja.moneda !== 'ARS' || cajaDest.moneda !== 'USD') {
        throw new BadRequestError(
          'Una compra de USD debe salir de una caja en ARS e ingresar en la caja en USD',
        );
      }
    } else if (tipo === 'extraccion') {
      if (caja.tipo !== 'bancarizada' || cajaDest.tipo !== 'efectivo') {
        throw new BadRequestError(
          'Una extracción debe pasar de la caja bancarizada ARS a la caja en efectivo',
        );
      }
    } else if (tipo === 'deposito') {
      if (caja.tipo !== 'efectivo' || cajaDest.tipo !== 'bancarizada') {
        throw new BadRequestError(
          'Un depósito debe pasar de la caja en efectivo a la caja bancarizada ARS',
        );
      }
    }

    idCuenta = null;
    idCategoria = null;
    idComprobante = null;
    facturado = false;
  } else {
    idCajaDestino = null;
    if (!idCuenta) {
      throw new BadRequestError('Seleccioná una cuenta para imputar el movimiento', [
        { campo: 'idCuenta', codigo: 'requerido', problema: 'cuenta requerida' },
      ]);
    }
    const cuenta = await cuentasRepository.obtenerCuentaPorId(idCuenta, client);
    if (!cuenta) {
      throw new BadRequestError('La cuenta indicada no existe', [
        { campo: 'idCuenta', codigo: 'invalido', problema: 'cuenta inexistente' },
      ]);
    }

    if (cuenta.esPersonal) {
      if (tipo === 'ingreso') {
        throw new BadRequestError(
          'La cuenta personal del dueño registra retiros y gastos personales, no ingresos del negocio',
          [{ campo: 'tipo', codigo: 'valor_no_permitido', problema: 'ingreso en cuenta personal' }],
        );
      }
      tipo = 'retiro';
    } else if (tipo === 'retiro') {
      throw new BadRequestError(
        'Para registrar un retiro o gasto personal seleccioná la cuenta "Personal dueño"',
        [{ campo: 'idCuenta', codigo: 'invalido', problema: 'retiro requiere cuenta personal' }],
      );
    }

    if (idCategoria) {
      const cat = await cuentasRepository.obtenerCategoriaPorId(idCategoria, client);
      if (!cat) {
        throw new BadRequestError('La categoría indicada no existe', [
          { campo: 'idCategoria', codigo: 'invalido', problema: 'categoria inexistente' },
        ]);
      }
      const ambitoEsperado: AmbitoCategoria = cuenta.esPersonal
        ? 'personal'
        : tipo === 'ingreso'
          ? 'ingreso'
          : 'egreso';
      if (cat.ambito !== ambitoEsperado) {
        throw new BadRequestError(
          `La categoría "${cat.nombre}" no corresponde al ámbito ${ambitoEsperado}`,
          [{ campo: 'idCategoria', codigo: 'invalido', problema: 'ambito incompatible' }],
        );
      }
    }

    if (idComprobante) {
      const comp = await cuentasRepository.obtenerComprobanteBasico(idComprobante, client);
      if (!comp) {
        throw new BadRequestError('El comprobante indicado no existe', [
          { campo: 'idComprobante', codigo: 'invalido', problema: 'comprobante inexistente' },
        ]);
      }
      if (!idPartner) {
        idPartner = comp.idPartner;
      }
      if (
        entrada.facturado === undefined &&
        tipo === 'ingreso' &&
        COMPROBANTES_FISCALES.has(comp.tipo)
      ) {
        facturado = true;
      }
    }
  }

  if (idPartner) {
    const existe = await cuentasRepository.existePartner(idPartner, client);
    if (!existe) {
      throw new BadRequestError('El partner indicado no existe', [
        { campo: 'idPartner', codigo: 'invalido', problema: 'partner inexistente' },
      ]);
    }
  }

  // Resolucion de montos ARS / USD y tipo de cambio
  let montoUsd = entrada.montoUsd ?? null;
  let tcAplicado = entrada.tcAplicado ?? null;
  let montoArs = entrada.montoArs;

  const requiereUsd = caja.moneda === 'USD' || tipo === 'compra_usd';

  if (requiereUsd) {
    if (!montoUsd || montoUsd <= 0) {
      throw new BadRequestError('Ingresá el monto en USD para movimientos de la caja USD', [
        { campo: 'montoUsd', codigo: 'requerido', problema: 'monto USD requerido' },
      ]);
    }
    if (tcAplicado && tcAplicado > 0) {
      montoArs = redondear2(montoUsd * tcAplicado);
    } else if (montoArs && montoArs > 0) {
      tcAplicado = redondear2(montoArs / montoUsd);
    } else {
      const tcBase = tcFecha;
      montoArs = redondear2(montoUsd * tcBase);
      if (entrada.estado === 'real') {
        tcAplicado = tcBase;
      }
    }
  } else if (montoUsd && montoUsd > 0 && (!montoArs || montoArs <= 0)) {
    const tcBase = tcAplicado && tcAplicado > 0 ? tcAplicado : tcFecha;
    montoArs = redondear2(montoUsd * tcBase);
  }

  if (!montoArs || montoArs <= 0) {
    throw new BadRequestError('Ingresá un monto en ARS mayor a cero', [
      { campo: 'montoArs', codigo: 'requerido', problema: 'monto ARS requerido' },
    ]);
  }

  const medioPago =
    entrada.medioPago !== undefined
      ? entrada.medioPago
      : caja.tipo === 'efectivo'
        ? 'Efectivo'
        : caja.tipo === 'bancarizada'
          ? 'Banco'
          : null;

  return {
    fecha: entrada.fecha,
    tipo,
    estado: entrada.estado,
    idCuenta,
    idCaja: caja.idCaja,
    idCajaDestino,
    idCategoria,
    idComprobante,
    idPartner,
    contraparteLibre: entrada.contraparteLibre ?? null,
    descripcion: entrada.descripcion,
    medioPago,
    montoArs: redondear2(montoArs),
    montoUsd: montoUsd !== null ? redondear2(montoUsd) : null,
    tcAplicado: tcAplicado !== null ? redondear2(tcAplicado) : null,
    facturado,
    numeroComprobanteExterno: entrada.numeroComprobanteExterno ?? null,
  };
}
