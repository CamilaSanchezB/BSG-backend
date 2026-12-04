/**
 * Servicio de partners.
 *
 * Hoy solo expone el listado minimo que necesita el selector de cliente del
 * alta de tickets. Cuando el modulo crezca (alta, edicion, ficha completa),
 * se agrega aqui sin tocar las otras capas.
 */
import { partnersRepository, type PartnerOpcion } from '../repositories/partners.repository.js';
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
};
