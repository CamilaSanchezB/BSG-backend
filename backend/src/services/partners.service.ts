/**
 * Servicio de partners.
 *
 * Hoy solo expone el listado minimo que necesita el selector de cliente del
 * alta de tickets. Cuando el modulo crezca (alta, edicion, ficha completa),
 * se agrega aqui sin tocar las otras capas.
 */
import {
  partnersRepository,
  type PartnerDetalle,
  type PartnerOpcion,
} from '../repositories/partners.repository.js';
import { NotFoundError } from '../utils/errors.js';
import type { UsuarioAutenticado } from '../types/auth.js';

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
};
