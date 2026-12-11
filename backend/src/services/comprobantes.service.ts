/**
 * Servicio de comprobantes.
 *
 * El modulo es deliberadamente angosto: se listan, se consultan, se cargan y
 * se les vincula el PDF. No hay DELETE, no hay baja logica y no se edita
 * nada fiscal.
 *
 * El motivo no es falta de tiempo. Un comprobante es el registro de algo que
 * ya paso, y lo que corrige la plata emitida es otro comprobante: para eso
 * estan `NC`, `NCE` y `ND` en el enum. Si la cabecera se pudiera editar, el
 * PDF adjunto y los datos dejarian de decir lo mismo y no habria forma de
 * saber cual de los dos vale. Y `detalle_comprobantes` cuelga con ON DELETE
 * CASCADE, asi que un DELETE de cabecera se llevaria los renglones sin
 * preguntar.
 *
 * La consecuencia incomoda, dicha en voz alta: un comprobante cargado con un
 * numero mal tipeado queda asi. Con NC/ND se arregla el importe, no el
 * numero. Si eso pasa seguido en produccion, el camino no es abrir el PATCH
 * sino un DELETE acotado (creado hace menos de N minutos, sin archivo
 * vinculado, auditado); no se escribe antes de que haga falta.
 */
import type { PoolClient } from 'pg';
import { withTransaction } from '../config/db.js';
import { existe as existeArchivoDisco, rutaAbsoluta } from '../config/almacenamiento.js';
import { archivosRepository } from '../repositories/archivos.repository.js';
import {
  comprobantesRepository,
  etiquetaComprobante,
  NumeracionAgotadaError,
  type Comprobante,
  type ComprobanteDetalle,
  type RenglonParaInsertar,
} from '../repositories/comprobantes.repository.js';
import { configuracionComprobantesRepository } from '../repositories/configuracion-comprobantes.repository.js';
import { cuentasRepository, type TipoMovimiento } from '../repositories/cuentas.repository.js';
import { listasPreciosRepository } from '../repositories/listas-precios.repository.js';
import { partnersRepository } from '../repositories/partners.repository.js';
import { correoService } from './correo.service.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { CampoInvalido } from '../middlewares/validate.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

interface Paginacion {
  pagina: number;
  porPagina: number;
  total: number;
  totalPaginas: number;
}

function paginar(pagina: number, porPagina: number, total: number): Paginacion {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

/** Error de base por violacion de unicidad. */
function esNumeracionDuplicada(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === '23505' &&
    (err as { constraint?: unknown }).constraint === 'comprobantes_numeracion_uq'
  );
}

export const comprobantesService = {
  async listar(
    usuario: UsuarioAutenticado,
    entrada: {
      pagina: number;
      porPagina: number;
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
    },
  ): Promise<{ items: Comprobante[]; paginacion: Paginacion }> {
    const { total, items } = await comprobantesRepository.listar({
      partnersHabilitados: usuario.partnersHabilitados,
      busqueda: entrada.busqueda,
      tipo: entrada.tipo,
      letra: entrada.letra,
      moneda: entrada.moneda,
      estado: entrada.estado,
      puntoVenta: entrada.puntoVenta,
      idPartner: entrada.idPartner,
      desde: entrada.desde,
      hasta: entrada.hasta,
      conArchivo: entrada.conArchivo,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return { items, paginacion: paginar(entrada.pagina, entrada.porPagina, total) };
  },

  /**
   * Detalle con renglones.
   *
   * 404 y no 403 cuando el comprobante existe pero esta fuera del alcance: un
   * 403 confirmaria que ese uuid existe en otra organizacion (A.8.3).
   */
  async obtener(usuario: UsuarioAutenticado, idComprobante: string): Promise<ComprobanteDetalle> {
    const cabecera = await comprobantesRepository.obtenerPorId(
      idComprobante,
      usuario.partnersHabilitados,
    );
    if (!cabecera) throw new NotFoundError('Comprobante no encontrado');

    const renglones = await comprobantesRepository.renglones(idComprobante);
    return { ...cabecera, renglones };
  },

  /**
   * Alta de cabecera y renglones en una transaccion.
   *
   * Una cabecera sin renglones no significa nada —sus totales se calculan de
   * ellos—, asi que no se admite cargarla sola y despues completarla: dos
   * llamadas dejan comprobantes en cero cada vez que la segunda falla.
   *
   * Los totales NO se reciben: los suma la base a partir de los renglones
   * (ver `comprobantesRepository.crear`).
   *
   * `numero` puede venir vacio para los tipos cuya configuracion tiene
   * `loNumeraElSistema` en true; en ese caso se asigna dentro de la
   * transaccion, desde `series_comprobantes`. Para el resto es obligatorio.
   * Quien decide eso es la tabla, no una constante del codigo.
   */
  async crear(
    usuario: UsuarioAutenticado,
    entrada: {
      idPartner: string;
      tipo: string;
      letra: string;
      moneda?: 'ARS' | 'USD' | undefined;
      puntoVenta: string;
      numero?: string | undefined;
      fechaEmision?: string | undefined;
      fechaVencimiento?: string | null | undefined;
      estado?: string | undefined;
      porcentajeDto: number;
      idArchivo?: string | undefined;
      idListaPrecio?: string | undefined;
      idCuenta?: string | null | undefined;
      idCaja?: string | null | undefined;
      renglones: readonly RenglonParaInsertar[];
    },
    contexto: Contexto,
  ): Promise<{ idComprobante: string; etiqueta: string }> {
    const campos: CampoInvalido[] = [];

    /* La configuracion del tipo manda: que numere el sistema y que letra es
       obligatoria son cosas que la usuaria edita en Configuracion, no
       constantes del codigo. */
    const config = await configuracionComprobantesRepository.obtenerTipo(entrada.tipo);
    if (!config) {
      /* El enum de la base y la tabla de configuracion dejaron de estar
         sincronizados: es un error de instalacion, no del cliente. */
      throw new Error(`No hay configuracion para el tipo de comprobante "${entrada.tipo}"`);
    }

    if (
      (entrada.estado === 'aceptado' || entrada.estado === 'rechazado') &&
      entrada.tipo !== 'PPTO'
    ) {
      campos.push({
        campo: 'estado',
        codigo: 'valor_no_permitido',
        problema: 'los estados aceptado y rechazado solo aplican a presupuestos (PPTO)',
      });
    }

    if (!config.activo) {
      throw new BadRequestError('Datos de entrada invalidos', [
        {
          campo: 'tipo',
          codigo: 'invalido',
          problema: `el tipo ${entrada.tipo} esta desactivado en la configuracion`,
        },
      ]);
    }

    /* `letraFija` significa que para este tipo la letra no se elige. Si la
       configuracion lo dice y el alta manda otra, gana la configuracion: una
       bandera que el servidor no mira la sostiene solo el formulario, y el
       dia que alguien postee a mano entra cualquier cosa. */
    if (config.letraFija && config.letraPorOmision !== null && entrada.letra !== config.letraPorOmision) {
      campos.push({
        campo: 'letra',
        codigo: 'valor_no_permitido',
        problema: `el tipo ${entrada.tipo} tiene la letra fija en ${config.letraPorOmision}`,
        opciones: [config.letraPorOmision],
      });
    }

    /* El numero de una factura, una nota o un recibo viene del documento que
       ya existe y el alta lo transcribe: inventarlo seria registrar algo
       distinto de lo que el cliente tiene en la mano. */
    if (entrada.numero === undefined && !config.loNumeraElSistema) {
      throw new BadRequestError('Datos de entrada invalidos', [
        {
          campo: 'numero',
          codigo: 'requerido',
          problema: `la configuracion del tipo ${entrada.tipo} no tiene activada la numeracion automatica`,
        },
      ]);
    }

    /* El numero repetido es el error mas frecuente de esta pantalla y no es
       de campo: la clave es la combinacion (tipo, letra, punto de venta,
       numero), asi que el mensaje nombra la etiqueta completa.

       Cuando lo asigna el sistema no hay nada que verificar todavia: el
       numero se calcula adentro de la transaccion. */
    if (entrada.numero !== undefined) {
      const clave = { ...entrada, numero: entrada.numero };
      if (await comprobantesRepository.numeracionTomada(clave)) {
        throw new ConflictError(`Ya existe el comprobante ${etiquetaComprobante(clave)}`);
      }
    }

    if (!(await comprobantesRepository.partnerUtilizable(entrada.idPartner, usuario.partnersHabilitados))) {
      /* Inexistente y fuera de alcance dan el mismo error, a proposito. */
      campos.push({
        campo: 'idPartner',
        codigo: 'invalido',
        problema: 'el partner no existe o no esta disponible',
      });
    }

    const existentes = await comprobantesRepository.productosExistentes(
      entrada.renglones.map((r) => r.idProducto),
    );
    entrada.renglones.forEach((r, i) => {
      if (!existentes.has(r.idProducto)) {
        /* Ruta indexada: en una factura de veinte renglones, sin el indice el
           panel sabe que algo esta mal y no sabe donde pintarlo. */
        campos.push({
          campo: `renglones.${i}.idProducto`,
          codigo: 'invalido',
          problema: 'el producto no existe',
        });
      }
    });

    if (entrada.idArchivo !== undefined) {
      campos.push(...(await this.validarArchivo(entrada.idArchivo, null)));
    }

    if (entrada.idListaPrecio !== undefined) {
      const lista = await listasPreciosRepository.obtenerPorId(entrada.idListaPrecio);
      if (!lista) {
        campos.push({
          campo: 'idListaPrecio',
          codigo: 'invalido',
          problema: 'la lista de precios no existe',
        });
      } else if (!lista.activo) {
        campos.push({
          campo: 'idListaPrecio',
          codigo: 'invalido',
          problema: 'la lista de precios esta inactiva',
        });
      } else {
        const partner = await partnersRepository.obtenerPorId(
          entrada.idPartner,
          usuario.partnersHabilitados,
        );
        if (partner !== null && lista.clasificacion !== partner.clasificacion) {
          campos.push({
            campo: 'idListaPrecio',
            codigo: 'invalido',
            problema: `la lista es de ${lista.clasificacion} y el partner es de tipo ${partner.clasificacion}`,
          });
        }
      }
    }

    if (campos.length > 0) {
      throw new BadRequestError('Datos de entrada invalidos', campos);
    }

    let creado: { idComprobante: string; numero: string };
    try {
      /* Cabecera y renglones en la misma transaccion: si el detalle falla, no
         queda una cabecera en cero que alguien tenga que limpiar a mano. */
      creado = await withTransaction(async (cliente) => {
        /* Adentro de la transaccion y con lock por serie: es lo que hace que
           dos altas simultaneas no puedan recibir el mismo numero. Si esto
           aborta, el numero no queda consumido. */
        const numero =
          entrada.numero ??
          (await comprobantesRepository.siguienteNumero(cliente, {
            tipo: entrada.tipo,
            letra: entrada.letra,
            puntoVenta: entrada.puntoVenta,
          }));

        /* Si el numero vino escrito a mano, la serie tiene que enterarse.
           Sin esto las dos formas de numerar se pisan: alguien transcribe el
           43 cuando la serie venia en 43, y la primera alta automatica pide
           un numero ya emitido y recibe un 409 inexplicable. */
        if (entrada.numero !== undefined) {
          await comprobantesRepository.sincronizarSerie(cliente, {
            tipo: entrada.tipo,
            letra: entrada.letra,
            puntoVenta: entrada.puntoVenta,
            numero: entrada.numero,
          });
        }

        let fechaVencimientoFinal: string | null;
        if (entrada.fechaVencimiento !== undefined) {
          fechaVencimientoFinal = entrada.fechaVencimiento;
        } else if (config.plazoVencimientoDias !== null) {
          const base = entrada.fechaEmision ?? new Date().toISOString().slice(0, 10);
          const d = new Date(`${base}T12:00:00Z`);
          d.setUTCDate(d.getUTCDate() + config.plazoVencimientoDias);
          fechaVencimientoFinal = d.toISOString().slice(0, 10);
        } else {
          fechaVencimientoFinal = null;
        }

        const monedaFinal = entrada.moneda ?? 'ARS';
        let idCuentaFinal: string | null = null;
        if (entrada.idCuenta !== undefined && entrada.idCuenta !== null) {
          const cuenta = await cuentasRepository.obtenerCuentaPorId(entrada.idCuenta, cliente);
          if (!cuenta) {
            throw new BadRequestError('La cuenta de imputacion indicada no existe', [
              { campo: 'idCuenta', codigo: 'invalido', problema: 'la cuenta no existe' },
            ]);
          }
          idCuentaFinal = cuenta.idCuenta;
        } else {
          const cuentaDef = await cuentasRepository.obtenerCuentaDefault(cliente);
          idCuentaFinal = cuentaDef?.idCuenta ?? null;
        }

        let idCajaFinal: string | null = null;
        if (entrada.idCaja !== undefined && entrada.idCaja !== null) {
          const caja = await cuentasRepository.obtenerCajaPorId(entrada.idCaja, cliente);
          if (!caja) {
            throw new BadRequestError('La caja de imputacion indicada no existe', [
              { campo: 'idCaja', codigo: 'invalido', problema: 'la caja no existe' },
            ]);
          }
          idCajaFinal = caja.idCaja;
        } else {
          const cajaDef = await cuentasRepository.obtenerCajaDefaultParaMoneda(monedaFinal, cliente);
          idCajaFinal = cajaDef?.idCaja ?? null;
        }

        const id = await comprobantesRepository.crear(cliente, {
          idPartner: entrada.idPartner,
          idArchivo: entrada.idArchivo ?? null,
          idListaPrecio: entrada.idListaPrecio ?? null,
          idCuenta: idCuentaFinal,
          idCaja: idCajaFinal,
          tipo: entrada.tipo,
          letra: entrada.letra,
          moneda: monedaFinal,
          puntoVenta: entrada.puntoVenta,
          numero,
          fechaEmision: entrada.fechaEmision ?? null,
          fechaVencimiento: fechaVencimientoFinal,
          estado: entrada.estado ?? 'nuevo',
          porcentajeDto: entrada.porcentajeDto,
          renglones: entrada.renglones,
        });

        await comprobantesRepository.insertarRenglones(cliente, id, entrada.renglones);

        if ((entrada.estado ?? 'nuevo') === 'pagado') {
          await generarMovimientoAutomaticoSiCorresponde(cliente, usuario, id, contexto);
        }

        return { idComprobante: id, numero };
      });
    } catch (err) {
      if (err instanceof NumeracionAgotadaError) {
        /* 409 y no 500: el estado del recurso es el problema, y el mensaje
           dice cual es la serie agotada. */
        throw new ConflictError(err.message);
      }
      /* Con numero explicito, la verificacion de arriba no es una reserva:
         entre ese SELECT y este INSERT otra sesion puede haber cargado el
         mismo numero. El indice unico es la garantia real y aqui se traduce
         al mismo 409. Con numero asignado por el sistema esto solo se alcanza
         si alguien inserto por fuera de la API en el instante exacto. */
      if (esNumeracionDuplicada(err)) {
        throw new ConflictError(
          entrada.numero !== undefined
            ? `Ya existe el comprobante ${etiquetaComprobante({ ...entrada, numero: entrada.numero })}`
            : 'La numeracion fue tomada por otra operacion. Volve a intentar.',
        );
      }
      throw err;
    }

    const etiqueta = etiquetaComprobante({ ...entrada, numero: creado.numero });

    auditar({
      accion: 'registro.creado',
      idUsuario: usuario.idUsuario,
      entidad: 'comprobantes',
      idEntidad: creado.idComprobante,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        etiqueta,
        idPartner: entrada.idPartner,
        renglones: entrada.renglones.length,
        conArchivo: entrada.idArchivo !== undefined,
        /* Queda registrado quien eligio el numero: si una serie sale
           desordenada, el log dice si lo asigno el sistema o una persona. */
        numeracion: entrada.numero === undefined ? 'asignada' : 'transcripta',
      },
    });

    return { idComprobante: creado.idComprobante, etiqueta };
  },

  /**
   * Vincula o desvincula el PDF. Es el unico cambio posible sobre un
   * comprobante ya cargado, y existe por dos casos reales: el PDF llego
   * despues de los datos, o se subio el equivocado.
   */
  async actualizar(
    usuario: UsuarioAutenticado,
    idComprobante: string,
    entrada: {
      idArchivo?: string | null | undefined;
      estado?: string | undefined;
      fechaVencimiento?: string | null | undefined;
      idCuenta?: string | null | undefined;
      idCaja?: string | null | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<ComprobanteDetalle> {
    /* Alcance antes que nada: fuera de el, 404 y no se revela que existe. */
    const antes = await comprobantesRepository.obtenerPorId(
      idComprobante,
      usuario.partnersHabilitados,
    );
    if (!antes) throw new NotFoundError('Comprobante no encontrado');

    if (
      (entrada.estado === 'aceptado' || entrada.estado === 'rechazado') &&
      antes.tipo !== 'PPTO'
    ) {
      throw new BadRequestError('Datos de entrada invalidos', [
        {
          campo: 'estado',
          codigo: 'valor_no_permitido',
          problema: 'los estados aceptado y rechazado solo aplican a presupuestos (PPTO)',
        },
      ]);
    }

    if (entrada.idArchivo !== undefined && entrada.idArchivo !== null) {
      const campos = await this.validarArchivo(entrada.idArchivo, idComprobante);
      if (campos.length > 0) throw new BadRequestError('Datos de entrada invalidos', campos);
    }

    const aplicado = await withTransaction(async (cliente) => {
      if (entrada.idCuenta !== undefined && entrada.idCuenta !== null) {
        const cuenta = await cuentasRepository.obtenerCuentaPorId(entrada.idCuenta, cliente);
        if (!cuenta) {
          throw new BadRequestError('La cuenta de imputacion indicada no existe', [
            { campo: 'idCuenta', codigo: 'invalido', problema: 'la cuenta no existe' },
          ]);
        }
      }

      if (entrada.idCaja !== undefined && entrada.idCaja !== null) {
        const caja = await cuentasRepository.obtenerCajaPorId(entrada.idCaja, cliente);
        if (!caja) {
          throw new BadRequestError('La caja de imputacion indicada no existe', [
            { campo: 'idCaja', codigo: 'invalido', problema: 'la caja no existe' },
          ]);
        }
      }

      const ok = await comprobantesRepository.actualizar(
        idComprobante,
        {
          idArchivo: entrada.idArchivo,
          estado: entrada.estado,
          fechaVencimiento: entrada.fechaVencimiento,
          idCuenta: entrada.idCuenta,
          idCaja: entrada.idCaja,
          fechaActualizacionEsperada: entrada.fechaActualizacion,
        },
        cliente,
      );

      if (!ok) return false;

      if (entrada.estado === 'pagado') {
        await generarMovimientoAutomaticoSiCorresponde(cliente, usuario, idComprobante, contexto);
      }

      return true;
    });

    if (!aplicado) {
      throw new ConflictError(
        'El comprobante fue modificado por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(usuario, idComprobante);

    auditar({
      accion: 'registro.modificado',
      idUsuario: usuario.idUsuario,
      entidad: 'comprobantes',
      idEntidad: idComprobante,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        etiqueta: antes.etiqueta,
        ...(entrada.idArchivo !== undefined
          ? { archivoDesde: antes.archivo?.idArchivo ?? null, archivoHacia: entrada.idArchivo }
          : {}),
        ...(entrada.estado !== undefined
          ? { estadoDesde: antes.estado, estadoHacia: entrada.estado }
          : {}),
        ...(entrada.fechaVencimiento !== undefined
          ? {
              vencimientoDesde: antes.fechaVencimiento,
              vencimientoHacia: entrada.fechaVencimiento,
            }
          : {}),
        ...(entrada.idCuenta !== undefined
          ? { cuentaDesde: antes.cuenta?.idCuenta ?? null, cuentaHacia: entrada.idCuenta }
          : {}),
        ...(entrada.idCaja !== undefined
          ? { cajaDesde: antes.caja?.idCaja ?? null, cajaHacia: entrada.idCaja }
          : {}),
      },
    });

    return despues;
  },

  /**
   * Comprobaciones del archivo que se quiere vincular.
   *
   * `comprobantes.id_archivo` no tiene indice unico en la base, asi que el
   * mismo PDF podria colgar de dos comprobantes y nada lo impediria: dos
   * facturas distintas mostrarian el mismo documento. `exceptoComprobante`
   * deja pasar el archivo que ya es de este comprobante, para que mandar el
   * mismo valor dos veces no sea un error.
   */
  async validarArchivo(
    idArchivo: string,
    exceptoComprobante: string | null,
  ): Promise<CampoInvalido[]> {
    const estado = await comprobantesRepository.estadoArchivo(idArchivo);

    if (!estado.existe) {
      return [{ campo: 'idArchivo', codigo: 'invalido', problema: 'el archivo no existe' }];
    }

    if (
      estado.idComprobanteVinculado !== null &&
      estado.idComprobanteVinculado !== exceptoComprobante
    ) {
      return [
        {
          campo: 'idArchivo',
          codigo: 'invalido',
          problema: 'el archivo ya esta vinculado a otro comprobante',
        },
      ];
    }

    return [];
  },

  /**
   * Envia un comprobante por correo electronico al contacto del partner
   * (o al correo indicado explicitamente cuando el partner no tiene contacto).
   * Adjunta el PDF vinculado si existe en disco.
   */
  async enviarCorreo(
    usuario: UsuarioAutenticado,
    idComprobante: string,
    entrada: {
      email?: string | undefined;
      mensaje?: string | undefined;
      marcarComoEnviado?: boolean | undefined;
    },
    contexto: Contexto,
  ): Promise<{
    enviado: boolean;
    destinatario: string;
    conAdjunto: boolean;
    estadoActualizado: boolean;
    motivo?: string;
  }> {
    const comprobante = await this.obtener(usuario, idComprobante);
    const partner = await partnersRepository.obtenerPorId(
      comprobante.partner.idPartner,
      usuario.partnersHabilitados,
    );

    const correoExplicit = entrada.email?.trim() || '';
    const correoContacto = partner?.contacto?.email?.trim() || '';
    const correoPartner = partner?.mail?.trim() || '';
    const destinatario = correoExplicit || correoContacto || correoPartner;

    if (!destinatario) {
      throw new BadRequestError(
        'El partner no tiene un correo de contacto cargado; indicá un correo destinatario.',
        [
          {
            campo: 'email',
            codigo: 'requerido',
            problema: 'el partner no tiene correo cargado; ingresá un correo destinatario',
          },
        ],
      );
    }

    const nombreDestinatario =
      !correoExplicit && correoContacto && partner?.contacto?.nombre
        ? partner.contacto.nombre
        : comprobante.partner.nombre;

    let adjunto: { filename: string; path: string; contentType?: string } | undefined;
    if (comprobante.archivo !== null) {
      const archivo = await archivosRepository.paraDescarga(
        comprobante.archivo.idArchivo,
        usuario.partnersHabilitados,
        usuario.idAgente !== null,
      );
      if (archivo && (await existeArchivoDisco(archivo.ruta))) {
        adjunto = {
          filename: archivo.nombre,
          path: rutaAbsoluta(archivo.ruta),
          contentType: archivo.mimeType,
        };
      }
    }

    const resultado = await correoService.enviarComprobante({
      para: destinatario,
      nombreDestinatario,
      razonSocialPartner: comprobante.partner.nombre,
      idComprobante: comprobante.idComprobante,
      etiqueta: comprobante.etiqueta,
      tipoDescripcion: comprobante.tipoDescripcion,
      fechaEmision: comprobante.fechaEmision,
      fechaVencimiento: comprobante.fechaVencimiento,
      moneda: comprobante.moneda,
      total: comprobante.total,
      mensaje: entrada.mensaje,
      adjunto,
    });

    let estadoActualizado = false;
    if (
      resultado.enviado &&
      entrada.marcarComoEnviado !== false &&
      (comprobante.estado === 'borrador' || comprobante.estado === 'nuevo')
    ) {
      await this.actualizar(
        usuario,
        comprobante.idComprobante,
        {
          estado: 'enviado',
          fechaActualizacion: comprobante.fechaActualizacion,
        },
        contexto,
      );
      estadoActualizado = true;
    }

    auditar({
      accion: 'datos.exportados',
      idUsuario: usuario.idUsuario,
      entidad: 'comprobantes',
      idEntidad: comprobante.idComprobante,
      resultado: resultado.enviado ? 'exito' : 'fallo',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        canal: 'correo',
        conAdjunto: Boolean(adjunto),
        estadoActualizado,
        ...(resultado.motivo ? { motivo: resultado.motivo } : {}),
      },
    });

    return {
      enviado: resultado.enviado,
      destinatario,
      conAdjunto: Boolean(adjunto),
      estadoActualizado,
      ...(resultado.motivo ? { motivo: resultado.motivo } : {}),
    };
  },
};

function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Genera automaticamente el movimiento financiero real cuando un comprobante
 * que mueve saldo (`signo !== 'neutro'`) pasa a estado `pagado`.
 *
 * Es idempotente: si el comprobante ya tiene al menos un movimiento imputado,
 * no vuelve a crear otro.
 */
async function generarMovimientoAutomaticoSiCorresponde(
  cliente: PoolClient,
  actor: UsuarioAutenticado,
  idComprobante: string,
  contexto: Contexto,
): Promise<void> {
  if (await cuentasRepository.existeMovimientoDeComprobante(idComprobante, cliente)) {
    return;
  }

  const { rows } = await cliente.query<{
    id_comprobante: string;
    tipo: string;
    letra: string;
    punto_venta: string;
    numero: string;
    moneda: 'ARS' | 'USD';
    total: string;
    id_partner: string;
    razon_social: string;
    clasificacion: 'cliente' | 'proveedor';
    signo: 'suma' | 'resta' | 'neutro';
    id_cuenta: string | null;
    id_caja: string | null;
  }>(
    `SELECT c.id_comprobante,
            c.tipo::text AS tipo,
            c.letra::text AS letra,
            c.punto_venta,
            c.numero,
            c.moneda,
            c.total,
            c.id_partner,
            p.razon_social,
            p.clasificacion::text AS clasificacion,
            COALESCE(tc.signo::text, 'neutro') AS signo,
            c.id_cuenta,
            c.id_caja
       FROM comprobantes c
       JOIN partners p ON p.id_partner = c.id_partner
       LEFT JOIN tipos_comprobantes tc ON tc.tipo = c.tipo
      WHERE c.id_comprobante = $1`,
    [idComprobante],
  );

  const comp = rows[0];
  if (!comp) return;
  if (comp.signo === 'neutro') return;

  const total = Number(comp.total);
  if (!Number.isFinite(total) || total <= 0) return;

  const cuenta = comp.id_cuenta
    ? await cuentasRepository.obtenerCuentaPorId(comp.id_cuenta, cliente)
    : await cuentasRepository.obtenerCuentaDefault(cliente);
  const caja = comp.id_caja
    ? await cuentasRepository.obtenerCajaPorId(comp.id_caja, cliente)
    : await cuentasRepository.obtenerCajaDefaultParaMoneda(comp.moneda, cliente);

  if (!cuenta || !caja) return;

  let tipoMovimiento: TipoMovimiento;
  if (comp.tipo === 'OP') {
    tipoMovimiento = 'egreso';
  } else if (comp.tipo === 'RC') {
    tipoMovimiento = 'ingreso';
  } else if (comp.clasificacion === 'proveedor') {
    tipoMovimiento = comp.signo === 'resta' ? 'ingreso' : 'egreso';
  } else {
    tipoMovimiento = comp.signo === 'resta' ? 'egreso' : 'ingreso';
  }

  if (cuenta.esPersonal) {
    if (tipoMovimiento === 'ingreso') return;
    tipoMovimiento = 'retiro';
  }

  const hoy = new Date().toISOString().slice(0, 10);
  const configFin = await cuentasRepository.obtenerConfiguracion(cliente);
  const tcFecha =
    (await cuentasRepository.obtenerTipoCambioParaFecha(hoy, cliente)) ??
    configFin.tipoCambioUsd;

  let montoArs = total;
  let montoUsd: number | null = null;
  let tcAplicado: number | null = null;

  if (comp.moneda === 'USD') {
    montoUsd = redondear2(total);
    tcAplicado = tcFecha;
    montoArs = redondear2(total * tcFecha);
  } else if (caja.moneda === 'USD') {
    montoArs = redondear2(total);
    tcAplicado = tcFecha;
    montoUsd = redondear2(total / tcFecha);
  }

  const etiqueta = etiquetaComprobante({
    tipo: comp.tipo,
    letra: comp.letra,
    puntoVenta: comp.punto_venta,
    numero: comp.numero,
  });

  const idMovimiento = await cuentasRepository.crearMovimiento(
    {
      fecha: hoy,
      tipo: tipoMovimiento,
      estado: 'real',
      idCuenta: cuenta.idCuenta,
      idCaja: caja.idCaja,
      idCajaDestino: null,
      idCategoria: null,
      idComprobante: comp.id_comprobante,
      idPartner: comp.id_partner,
      contraparteLibre: null,
      descripcion: `${etiqueta} · ${comp.razon_social}`,
      medioPago:
        caja.tipo === 'efectivo'
          ? 'Efectivo'
          : caja.tipo === 'bancarizada'
            ? 'Banco'
            : null,
      montoArs,
      montoUsd,
      tcAplicado,
      facturado:
        tipoMovimiento === 'ingreso' && ['FC', 'FCE', 'ND'].includes(comp.tipo),
      numeroComprobanteExterno: null,
      creadoPor: actor.idUsuario,
    },
    cliente,
  );

  auditar({
    accion: 'registro.creado',
    idUsuario: actor.idUsuario,
    entidad: 'movimientos_financieros',
    idEntidad: idMovimiento,
    resultado: 'exito',
    ip: contexto.ip,
    requestId: contexto.requestId,
    metadatos: {
      origen: 'comprobante_pagado',
      idComprobante: comp.id_comprobante,
      tipo: tipoMovimiento,
      montoArs,
      montoUsd,
      idCuenta: cuenta.idCuenta,
      idCaja: caja.idCaja,
    },
  });
}
