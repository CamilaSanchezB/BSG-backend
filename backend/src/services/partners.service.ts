/**
 * Servicio de partners (ABM completo + validacion de detalle dinamico).
 */
import {
  partnersRepository,
  type PartnerDetalle,
  type PartnerOpcion,
} from '../repositories/partners.repository.js';
import { listasPreciosRepository } from '../repositories/listas-precios.repository.js';
import { tiposPartnersRepository } from '../repositories/tipos-partners.repository.js';
import { comprobantesRepository } from '../repositories/comprobantes.repository.js';
import {
  FRECUENCIAS_FACTURACION,
  type DefinicionCampo,
} from '../schemas/tipos-partners.schema.js';
import { calcularProximaFacturacion } from './facturacion-recurrente.service.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import type { CampoInvalido } from '../middlewares/validate.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

export interface ListarPartnersEntrada {
  pagina: number;
  porPagina: number;
  busqueda?: string | undefined;
  clasificacion: 'cliente' | 'proveedor';
  activo: boolean | 'todos';
  idTipoPartner?: string | undefined;
}

export interface ListarPartnersSalida {
  items: PartnerOpcion[];
  paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
}

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valida y normaliza el objeto `detalle` contra el `esquemaCampos` del tipo
 * de partner. Solo se conservan claves definidas en el esquema o valores
 * validos, reportando errores campo por campo.
 */
async function validarDetalleDinamico(
  esquemaCampos: readonly DefinicionCampo[],
  detalleEntrada: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const errores: CampoInvalido[] = [];
  const limpio: Record<string, unknown> = {};
  const idsProductosAValidar: { campo: string; idProducto: string }[] = [];

  for (const def of esquemaCampos) {
    const valor = detalleEntrada[def.clave];
    const vacio =
      valor === undefined ||
      valor === null ||
      (typeof valor === 'string' && valor.trim() === '') ||
      (Array.isArray(valor) && valor.length === 0);

    if (vacio) {
      if (def.requerido) {
        errores.push({
          campo: `detalle.${def.clave}`,
          codigo: 'requerido',
          problema: `el campo "${def.etiqueta}" es obligatorio`,
        });
      }
      continue;
    }

    switch (def.tipo) {
      case 'texto': {
        if (typeof valor !== 'string') {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'invalido',
            problema: `"${def.etiqueta}" debe ser texto`,
          });
        } else {
          limpio[def.clave] = valor.trim();
        }
        break;
      }
      case 'numero': {
        const num = typeof valor === 'number' ? valor : Number(valor);
        if (!Number.isFinite(num)) {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'invalido',
            problema: `"${def.etiqueta}" debe ser un numero valido`,
          });
        } else {
          limpio[def.clave] = num;
        }
        break;
      }
      case 'fecha': {
        if (typeof valor !== 'string' || !FECHA_ISO_RE.test(valor.trim())) {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'invalido',
            problema: `"${def.etiqueta}" debe tener formato AAAA-MM-DD`,
          });
        } else {
          limpio[def.clave] = valor.trim();
        }
        break;
      }
      case 'booleano': {
        if (typeof valor !== 'boolean') {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'invalido',
            problema: `"${def.etiqueta}" debe ser verdadero o falso`,
          });
        } else {
          limpio[def.clave] = valor;
        }
        break;
      }
      case 'seleccion': {
        const opciones = def.opciones ?? [];
        if (typeof valor !== 'string' || !opciones.includes(valor)) {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'valor_no_permitido',
            problema: `"${def.etiqueta}" debe ser una de las opciones permitidas`,
            opciones,
          });
        } else {
          limpio[def.clave] = valor;
        }
        break;
      }
      case 'frecuencia': {
        if (
          typeof valor !== 'string' ||
          !(FRECUENCIAS_FACTURACION as readonly string[]).includes(valor)
        ) {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'valor_no_permitido',
            problema: `"${def.etiqueta}" debe ser una frecuencia valida`,
            opciones: [...FRECUENCIAS_FACTURACION],
          });
        } else {
          limpio[def.clave] = valor;
        }
        break;
      }
      case 'servicios': {
        if (!Array.isArray(valor)) {
          errores.push({
            campo: `detalle.${def.clave}`,
            codigo: 'invalido',
            problema: `"${def.etiqueta}" debe ser una lista de servicios`,
          });
          break;
        }
        const itemsLimpios: { idProducto: string; cantidad: number; porcentajeDto: number }[] = [];
        valor.forEach((raw, idx) => {
          if (typeof raw !== 'object' || raw === null) {
            errores.push({
              campo: `detalle.${def.clave}.${idx}`,
              codigo: 'invalido',
              problema: 'servicio invalido',
            });
            return;
          }
          const r = raw as Record<string, unknown>;
          const idProd = typeof r.idProducto === 'string' ? r.idProducto.trim() : '';
          const cant = Number(r.cantidad);
          const dto =
            r.porcentajeDto !== undefined && r.porcentajeDto !== null
              ? Number(r.porcentajeDto)
              : 0;

          if (!UUID_RE.test(idProd)) {
            errores.push({
              campo: `detalle.${def.clave}.${idx}.idProducto`,
              codigo: 'invalido',
              problema: 'debe seleccionar un producto/servicio valido',
            });
            return;
          }
          if (!Number.isFinite(cant) || cant <= 0) {
            errores.push({
              campo: `detalle.${def.clave}.${idx}.cantidad`,
              codigo: 'invalido',
              problema: 'la cantidad debe ser mayor a 0',
            });
            return;
          }
          if (!Number.isFinite(dto) || dto < 0 || dto > 100) {
            errores.push({
              campo: `detalle.${def.clave}.${idx}.porcentajeDto`,
              codigo: 'invalido',
              problema: 'el descuento debe estar entre 0 y 100',
            });
            return;
          }
          idsProductosAValidar.push({
            campo: `detalle.${def.clave}.${idx}.idProducto`,
            idProducto: idProd,
          });
          itemsLimpios.push({ idProducto: idProd, cantidad: cant, porcentajeDto: dto });
        });
        limpio[def.clave] = itemsLimpios;
        break;
      }
    }
  }

  if (idsProductosAValidar.length > 0) {
    const existentes = await comprobantesRepository.productosExistentes(
      idsProductosAValidar.map((x) => x.idProducto),
    );
    for (const item of idsProductosAValidar) {
      if (!existentes.has(item.idProducto)) {
        errores.push({
          campo: item.campo,
          codigo: 'invalido',
          problema: 'el producto/servicio indicado no existe',
        });
      }
    }
  }

  if (errores.length > 0) {
    throw new BadRequestError('Hay errores en los campos dinamicos del partner', errores);
  }

  return limpio;
}

async function validarListaPrecio(
  idListaPrecio: string,
  clasificacion: string,
): Promise<void> {
  const lista = await listasPreciosRepository.obtenerPorId(idListaPrecio);
  if (!lista) {
    throw new BadRequestError('La lista de precios indicada no existe', [
      { campo: 'idListaPrecio', codigo: 'invalido', problema: 'la lista de precios no existe' },
    ]);
  }
  if (!lista.activo) {
    throw new BadRequestError('La lista de precios esta dada de baja', [
      { campo: 'idListaPrecio', codigo: 'invalido', problema: 'la lista de precios esta inactiva' },
    ]);
  }
  if (lista.clasificacion !== clasificacion) {
    throw new BadRequestError(
      `No se puede asignar una lista de ${lista.clasificacion} a un partner de tipo ${clasificacion}`,
      [
        {
          campo: 'idListaPrecio',
          codigo: 'invalido',
          problema: `debe ser una lista de clasificacion ${clasificacion}`,
        },
      ],
    );
  }
}

export const partnersService = {
  async listar(
    usuario: UsuarioAutenticado,
    entrada: ListarPartnersEntrada,
  ): Promise<ListarPartnersSalida> {
    const { total, items } = await partnersRepository.listar({
      partnersHabilitados: usuario.partnersHabilitados,
      busqueda: entrada.busqueda,
      clasificacion: entrada.clasificacion,
      activo: entrada.activo,
      idTipoPartner: entrada.idTipoPartner,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return {
      items,
      paginacion: {
        pagina: entrada.pagina,
        porPagina: entrada.porPagina,
        total,
        totalPaginas: Math.ceil(total / entrada.porPagina),
      },
    };
  },

  async obtener(usuario: UsuarioAutenticado, idPartner: string): Promise<PartnerDetalle> {
    const partner = await partnersRepository.obtenerPorId(
      idPartner,
      usuario.partnersHabilitados,
    );
    if (!partner) throw new NotFoundError('Partner no encontrado');
    return partner;
  },

  async crear(
    usuario: UsuarioAutenticado,
    entrada: {
      codigo: string;
      razonSocial: string;
      clasificacion: 'cliente' | 'proveedor';
      idTipoPartner: string;
      idListaPrecio: string;
      cuit?: string | null | undefined;
      telefono?: string | null | undefined;
      mail?: string | null | undefined;
      condicionIva?: string | null | undefined;
      origen?: string | null | undefined;
      potencial: boolean;
      detalle: Record<string, unknown>;
    },
    contexto: Contexto,
  ): Promise<PartnerDetalle> {
    if (await partnersRepository.codigoTomado(entrada.codigo)) {
      throw new ConflictError(`Ya existe un partner con el codigo "${entrada.codigo}"`);
    }

    const tipoPartner = await tiposPartnersRepository.obtenerPorId(entrada.idTipoPartner);
    if (!tipoPartner || !tipoPartner.activo) {
      throw new BadRequestError('El tipo de partner indicado no existe o esta inactivo', [
        {
          campo: 'idTipoPartner',
          codigo: 'invalido',
          problema: 'el tipo de partner no existe o esta inactivo',
        },
      ]);
    }

    await validarListaPrecio(entrada.idListaPrecio, entrada.clasificacion);

    const detalleValidado = await validarDetalleDinamico(
      tipoPartner.esquemaCampos,
      entrada.detalle,
    );

    const proximaFacturacion = calcularProximaFacturacion(
      tipoPartner.esquemaCampos,
      detalleValidado,
      tipoPartner.generaFacturaRecurrente,
      null,
    );

    const idPartner = await partnersRepository.crear({
      codigo: entrada.codigo,
      razonSocial: entrada.razonSocial,
      clasificacion: entrada.clasificacion,
      idTipoPartner: entrada.idTipoPartner,
      idListaPrecio: entrada.idListaPrecio,
      cuit: entrada.cuit ?? null,
      telefono: entrada.telefono ?? null,
      mail: entrada.mail ?? null,
      condicionIva: entrada.condicionIva ?? null,
      origen: entrada.origen ?? null,
      potencial: entrada.potencial,
      detalle: detalleValidado,
      proximaFacturacion,
    });

    const creado = await this.obtener(usuario, idPartner);

    auditar({
      accion: 'registro.creado',
      idUsuario: usuario.idUsuario,
      entidad: 'partners',
      idEntidad: idPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: creado.codigo,
        razonSocial: creado.nombre,
        clasificacion: creado.clasificacion,
        tipo: creado.tipoCodigo,
      },
    });

    return creado;
  },

  async actualizar(
    usuario: UsuarioAutenticado,
    idPartner: string,
    entrada: {
      razonSocial?: string | undefined;
      idTipoPartner?: string | undefined;
      idListaPrecio?: string | undefined;
      cuit?: string | null | undefined;
      telefono?: string | null | undefined;
      mail?: string | null | undefined;
      condicionIva?: string | null | undefined;
      origen?: string | null | undefined;
      idUsuarioContacto?: string | null | undefined;
      potencial?: boolean | undefined;
      activo?: boolean | undefined;
      detalle?: Record<string, unknown> | undefined;
    },
    contexto: Contexto,
  ): Promise<PartnerDetalle> {
    const antes = await partnersRepository.obtenerPorId(
      idPartner,
      usuario.partnersHabilitados,
    );
    if (!antes) throw new NotFoundError('Partner no encontrado');

    if (entrada.idListaPrecio !== undefined) {
      await validarListaPrecio(entrada.idListaPrecio, antes.clasificacion);
    }

    if (entrada.idUsuarioContacto !== undefined && entrada.idUsuarioContacto !== null) {
      const valido = await partnersRepository.contactoPerteneceAPartner(
        entrada.idUsuarioContacto,
        idPartner,
      );
      if (!valido) {
        throw new BadRequestError(
          'El contacto principal debe ser un usuario activo vinculado a este partner',
          [
            {
              campo: 'idUsuarioContacto',
              codigo: 'invalido',
              problema: 'el usuario indicado no esta vinculado a este partner o esta inactivo',
            },
          ],
        );
      }
    }

    let tipoFinal = {
      esquemaCampos: antes.esquemaCampos,
      generaFacturaRecurrente: antes.generaFacturaRecurrente,
    };

    if (entrada.idTipoPartner !== undefined && entrada.idTipoPartner !== antes.idTipoPartner) {
      const nuevoTipo = await tiposPartnersRepository.obtenerPorId(entrada.idTipoPartner);
      if (!nuevoTipo || !nuevoTipo.activo) {
        throw new BadRequestError('El tipo de partner indicado no existe o esta inactivo', [
          {
            campo: 'idTipoPartner',
            codigo: 'invalido',
            problema: 'el tipo de partner no existe o esta inactivo',
          },
        ]);
      }
      tipoFinal = {
        esquemaCampos: nuevoTipo.esquemaCampos,
        generaFacturaRecurrente: nuevoTipo.generaFacturaRecurrente,
      };
    }

    let detalleFinal: Record<string, unknown> | undefined;
    let proximaFacturacionFinal: string | null | undefined;

    if (entrada.detalle !== undefined || entrada.idTipoPartner !== undefined) {
      const detalleAValidar = entrada.detalle ?? antes.detalle;
      detalleFinal = await validarDetalleDinamico(tipoFinal.esquemaCampos, detalleAValidar);
      proximaFacturacionFinal = calcularProximaFacturacion(
        tipoFinal.esquemaCampos,
        detalleFinal,
        tipoFinal.generaFacturaRecurrente,
        antes.ultimaFacturacion,
      );
    }

    await partnersRepository.actualizar(idPartner, {
      ...entrada,
      ...(detalleFinal !== undefined ? { detalle: detalleFinal } : {}),
      ...(proximaFacturacionFinal !== undefined
        ? { proximaFacturacion: proximaFacturacionFinal }
        : {}),
    });

    const despues = await this.obtener(usuario, idPartner);

    auditar({
      accion: 'registro.modificado',
      idUsuario: usuario.idUsuario,
      entidad: 'partners',
      idEntidad: idPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        partner: antes.codigo,
        tipoDesde: antes.tipoCodigo,
        tipoHacia: despues.tipoCodigo,
        activoDesde: antes.activo,
        activoHacia: despues.activo,
      },
    });

    return despues;
  },

  async eliminar(
    usuario: UsuarioAutenticado,
    idPartner: string,
    contexto: Contexto,
  ): Promise<void> {
    const antes = await partnersRepository.obtenerPorId(
      idPartner,
      usuario.partnersHabilitados,
    );
    if (!antes) throw new NotFoundError('Partner no encontrado');

    await partnersRepository.actualizar(idPartner, { activo: false });

    auditar({
      accion: 'registro.eliminado',
      idUsuario: usuario.idUsuario,
      entidad: 'partners',
      idEntidad: idPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { partner: antes.codigo, bajaLogica: true },
    });
  },
};
