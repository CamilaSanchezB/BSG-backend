/**
 * Servicio de tickets: reglas de negocio y decisiones de autorizacion a nivel
 * de registro. No toca `req`/`res` (eso es del controlador) ni escribe SQL
 * (eso es del repositorio), asi que se puede testear sin HTTP ni base.
 */
import { ticketsRepository, type TicketDetalle, type TicketListado } from '../repositories/tickets.repository.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

const ESTADO_INICIAL = 'nuevo';

export interface ListarTicketsEntrada {
  pagina: number;
  porPagina: number;
  estado?: string | undefined;
  idCliente?: string | undefined;
}

export interface ListarTicketsSalida {
  items: TicketListado[];
  paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
}

export interface CrearTicketEntrada {
  titulo: string;
  descripcion: string;
  prioridad: 'baja' | 'media' | 'alta' | 'critica';
  /** Solo lo envian los agentes internos; el usuario de cliente lo hereda. */
  idCliente?: string | undefined;
}

export const ticketsService = {
  async listar(
    usuario: UsuarioAutenticado,
    entrada: ListarTicketsEntrada,
  ): Promise<ListarTicketsSalida> {
    const { total, items } = await ticketsRepository.listar({
      partnersHabilitados: usuario.partnersHabilitados,
      estado: entrada.estado,
      idCliente: entrada.idCliente,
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

  async obtener(usuario: UsuarioAutenticado, idTicket: string): Promise<TicketDetalle> {
    const ticket = await ticketsRepository.obtenerPorId(idTicket, usuario.partnersHabilitados);

    /* 404 y no 403 cuando el ticket existe pero esta fuera del alcance: un
       403 confirmaria que ese UUID existe, lo que ya es informacion. */
    if (!ticket) throw new NotFoundError('Ticket no encontrado');

    return ticket;
  },

  async crear(
    usuario: UsuarioAutenticado,
    entrada: CrearTicketEntrada,
    contexto: { ip?: string | undefined; requestId: string },
  ): Promise<{ idTicket: string; numero: string }> {
    const esInterno = usuario.idAgente !== null;

    /* Resolucion del cliente del ticket.
       - Usuario de cliente: se fuerza su propio partner. Nunca se confia en
         el idCliente que venga del cuerpo (A.8.3).
       - Agente interno: debe indicar el cliente explicitamente. */
    let idCliente: string;
    /* Fila de usuarios_clientes que se guarda como solicitante del ticket.
       Null para agentes internos: ellos no son usuarios de cliente. */
    let idUsuarioCliente: string | null = null;

    if (esInterno) {
      if (!entrada.idCliente) {
        throw new BadRequestError('Un agente debe indicar el cliente del ticket');
      }
      idCliente = entrada.idCliente;
    } else {
      const vinculo = usuario.vinculosCliente[0];
      if (!vinculo) {
        throw new ForbiddenError('El usuario no esta habilitado sobre ningun cliente');
      }
      const propio = vinculo.idCliente;
      if (entrada.idCliente && entrada.idCliente !== propio) {
        /* Intento de crear un ticket a nombre de otro cliente: se audita. */
        auditar({
          accion: 'permiso.denegado',
          idUsuario: usuario.idUsuario,
          entidad: 'tickets',
          resultado: 'fallo',
          ip: contexto.ip,
          requestId: contexto.requestId,
          metadatos: { motivo: 'idCliente ajeno al alcance del usuario' },
        });
        throw new ForbiddenError('No puede crear tickets para otro cliente');
      }
      idCliente = propio;
      idUsuarioCliente = vinculo.idUsuarioCliente;
    }

    const idEstado = await ticketsRepository.idEstadoPorCodigo(ESTADO_INICIAL);
    if (!idEstado) {
      /* Catalogo incompleto: es un error de configuracion, no del cliente. */
      throw new Error(`No existe el estado inicial de ticket "${ESTADO_INICIAL}"`);
    }

    const creado = await ticketsRepository.crear({
      idCliente,
      idEstadoTicket: idEstado,
      /* La FK compuesta de la base exige que este vinculo pertenezca al
         mismo partner del ticket; por eso ambos salen del mismo vinculo. */
      idUsuarioCliente,
      titulo: entrada.titulo,
      descripcion: entrada.descripcion,
      prioridad: entrada.prioridad,
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: usuario.idUsuario,
      entidad: 'tickets',
      idEntidad: creado.idTicket,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { numero: creado.numero, idCliente },
    });

    return creado;
  },
};
