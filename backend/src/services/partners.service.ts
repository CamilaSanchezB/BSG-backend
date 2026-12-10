/**
 * Servicio de partners.
 */
import {
  partnersRepository,
  type PartnerDetalle,
  type PartnerOpcion,
} from '../repositories/partners.repository.js';
import { listasPreciosRepository } from '../repositories/listas-precios.repository.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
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
}

export interface ListarPartnersSalida {
  items: PartnerOpcion[];
  paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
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

  /**
   * Detalle por id.
   *
   * 404 tanto si no existe como si esta fuera del alcance: un 403 le
   * confirmaria al usuario que ese UUID corresponde a un partner real.
   * Mismo criterio que en tickets.
   */
  async obtener(usuario: UsuarioAutenticado, idPartner: string): Promise<PartnerDetalle> {
    const partner = await partnersRepository.obtenerPorId(
      idPartner,
      usuario.partnersHabilitados,
    );
    if (!partner) throw new NotFoundError('Cliente no encontrado');
    return partner;
  },

  /**
   * Asigna la lista de precios por defecto del partner.
   *
   * La lista debe existir, estar activa y coincidir con la clasificacion del
   * partner (cliente <-> lista de cliente, proveedor <-> lista de proveedor).
   */
  async actualizar(
    usuario: UsuarioAutenticado,
    idPartner: string,
    entrada: { idListaPrecio: string },
    contexto: Contexto,
  ): Promise<PartnerDetalle> {
    const antes = await partnersRepository.obtenerPorId(
      idPartner,
      usuario.partnersHabilitados,
    );
    if (!antes) throw new NotFoundError('Partner no encontrado');

    const lista = await listasPreciosRepository.obtenerPorId(entrada.idListaPrecio);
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
    if (lista.clasificacion !== antes.clasificacion) {
      throw new BadRequestError(
        `No se puede asignar una lista de ${lista.clasificacion} a un partner de tipo ${antes.clasificacion}`,
        [
          {
            campo: 'idListaPrecio',
            codigo: 'invalido',
            problema: `debe ser una lista de clasificacion ${antes.clasificacion}`,
          },
        ],
      );
    }

    await partnersRepository.actualizarListaPrecio(idPartner, entrada.idListaPrecio);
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
        listaPrecioDesde: antes.listaPrecio.codigo,
        listaPrecioHacia: despues.listaPrecio.codigo,
      },
    });

    return despues;
  },
};
