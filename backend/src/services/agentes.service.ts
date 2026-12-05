/** Servicio de agentes: listado para el selector de asignacion. */
import { agentesRepository, type AgenteOpcion } from '../repositories/agentes.repository.js';

export interface ListarAgentesSalida {
  items: AgenteOpcion[];
  paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
}

export const agentesService = {
  async listar(entrada: {
    pagina: number;
    porPagina: number;
    busqueda?: string | undefined;
  }): Promise<ListarAgentesSalida> {
    const { total, items } = await agentesRepository.listar({
      busqueda: entrada.busqueda,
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
