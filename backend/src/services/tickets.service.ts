/**
 * Servicio de tickets: reglas de negocio y decisiones de autorizacion a nivel
 * de registro. No toca `req`/`res` (eso es del controlador) ni escribe SQL
 * (eso es del repositorio), asi que se puede testear sin HTTP ni base.
 */
import {
  ticketsRepository,
  type DetalleTicket,
  type TicketDetalle,
  type TicketListado,
  type TipoIncidenciaTicket,
} from '../repositories/tickets.repository.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import { archivosService } from './archivos.service.js';
import { areasService } from './areas.service.js';
import { withTransaction } from '../config/db.js';
import type { AdjuntoListado } from '../repositories/archivos.repository.js';
import type { UsuarioAutenticado } from '../types/auth.js';
import {
  esEstadoConocido,
  esTransicionValida,
  transicionesPosibles,
  type EstadoTicket,
} from './estados-ticket.js';

const ESTADO_INICIAL = 'nuevo';

export interface TransicionDisponible {
  estado: EstadoTicket;
  descripcion: string;
}

/** Detalle enriquecido con lo que el panel necesita para pintar acciones. */
export interface TicketDetalleConAcciones extends TicketDetalle {
  /**
   * Estados a los que ESTE usuario puede mover ESTE ticket.
   *
   * Se devuelve para que el panel no reimplemente la maquina de estados: si
   * las reglas cambian, la UI se adapta sin tocar codigo. Lista vacia = no
   * hay acciones de estado disponibles.
   */
  transicionesPosibles: TransicionDisponible[];
  /** Si el usuario puede cambiar prioridad y asignacion (solo agentes). */
  puedeGestionar: boolean;
  /**
   * Adjuntos del ticket y de todas sus entradas, ya filtrados por
   * visibilidad. Sin la ruta a proposito: el panel pide GET /archivos/:id y
   * nunca construye una URL de archivo a mano, asi que mover el
   * almacenamiento a otro backend no afecta al cliente.
   */
  adjuntos: AdjuntoListado[];
}

export interface ListarTicketsEntrada {
  pagina: number;
  porPagina: number;
  busqueda?: string | undefined;
  estado?: string | undefined;
  prioridad?: string | undefined;
  idCliente?: string | undefined;
  idAgente?: string | undefined;
  idArea?: string | undefined;
  tipoIncidencia?: TipoIncidenciaTicket | undefined;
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
  /** Dueno del ticket (usuario cliente del partner); opcional para agentes. */
  idUsuarioCliente?: string | null | undefined;
  /** Software o hardware. Si es hardware impacta en el activo imputado al dueno. */
  tipoIncidencia?: TipoIncidenciaTicket | null | undefined;
  /** Area opcional. Si un usuario de cliente la omite, toma su area predeterminada. */
  idArea?: string | null | undefined;
  idArchivos: string[];
}

export interface ActualizarTicketEntrada {
  estado?: EstadoTicket | undefined;
  prioridad?: 'baja' | 'media' | 'alta' | 'critica' | undefined;
  idAgente?: string | null | undefined;
  idArea?: string | null | undefined;
  idUsuarioCliente?: string | null | undefined;
  tipoIncidencia?: TipoIncidenciaTicket | null | undefined;
  fechaActualizacion?: string | undefined;
}

export interface CrearDetalleEntrada {
  cuerpo: string;
  esInterno: boolean;
  tipo: 'mensaje' | 'comentario' | 'resolucion';
  idCitado?: string | undefined;
  idArchivos: string[];
}

function paginar(pagina: number, porPagina: number, total: number) {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

/**
 * Si es usuario de cliente y NO tiene permiso `tickets_cliente` (lectura),
 * solo puede operar sobre los tickets creados por sus propios vinculos
 * `usuarios_clientes`. Si es interno o tiene `tickets_cliente`, devuelve null
 * (sin restriccion de autor).
 */
function alcanceUsuarioCliente(usuario: UsuarioAutenticado): string[] | null {
  if (usuario.partnersHabilitados.length === 0) return null;
  const veTodos = usuario.permisos.some((p) => p.modulo === 'tickets_cliente' && p.lectura);
  if (veTodos) return null;
  return usuario.vinculosCliente.map((v) => v.idUsuarioCliente);
}

export const ticketsService = {
  async listar(
    usuario: UsuarioAutenticado,
    entrada: ListarTicketsEntrada,
  ): Promise<ListarTicketsSalida> {
    const { total, items } = await ticketsRepository.listar({
      partnersHabilitados: usuario.partnersHabilitados,
      usuariosClienteHabilitados: alcanceUsuarioCliente(usuario),
      busqueda: entrada.busqueda,
      estado: entrada.estado,
      prioridad: entrada.prioridad,
      idCliente: entrada.idCliente,
      idAgente: entrada.idAgente,
      idArea: entrada.idArea,
      tipoIncidencia: entrada.tipoIncidencia,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return { items, paginacion: paginar(entrada.pagina, entrada.porPagina, total) };
  },

  async obtener(
    usuario: UsuarioAutenticado,
    idTicket: string,
  ): Promise<TicketDetalleConAcciones> {
    const ticket = await ticketsRepository.obtenerPorId(
      idTicket,
      usuario.partnersHabilitados,
      alcanceUsuarioCliente(usuario),
    );

    /* 404 y no 403 cuando el ticket existe pero esta fuera del alcance: un
       403 confirmaria que ese UUID existe, lo que ya es informacion. */
    if (!ticket) throw new NotFoundError('Ticket no encontrado');

    const esAgente = usuario.idAgente !== null;
    return {
      ...ticket,
      transicionesPosibles: await this.transicionesDe(ticket.estado, esAgente),
      puedeGestionar: esAgente,
      adjuntos: await archivosService.deTicket(idTicket, esAgente),
    };
  },

  /** Traduce codigos de transicion a `{ estado, descripcion }` del catalogo. */
  async transicionesDe(
    estadoActual: string,
    esAgente: boolean,
  ): Promise<TransicionDisponible[]> {
    if (!esEstadoConocido(estadoActual)) {
      /* El ticket esta en un estado que la maquina no conoce: no se ofrecen
         acciones en lugar de adivinar. Pasa si alguien agrega un estado al
         catalogo sin agregarlo a estados-ticket.ts. */
      return [];
    }

    const codigos = transicionesPosibles(estadoActual, esAgente);
    if (codigos.length === 0) return [];

    const catalogo = await ticketsRepository.catalogoEstados();
    const porCodigo = new Map(catalogo.map((e) => [e.codigo, e]));

    return codigos.flatMap((codigo) => {
      const entrada = porCodigo.get(codigo);
      /* Si el estado destino esta inactivo en el catalogo, no se ofrece. */
      return entrada ? [{ estado: codigo, descripcion: entrada.descripcion }] : [];
    });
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
    let idUsuarioDueno: string | null = null;

    if (esInterno) {
      if (!entrada.idCliente) {
        throw new BadRequestError('Un agente debe indicar el cliente del ticket');
      }
      idCliente = entrada.idCliente;
      if (entrada.idUsuarioCliente) {
        const vinculoValido = await ticketsRepository.usuarioClienteDePartner(
          entrada.idUsuarioCliente,
          idCliente,
        );
        if (!vinculoValido) {
          throw new BadRequestError(
            'El usuario dueño del ticket no existe o no pertenece al cliente indicado',
          );
        }
        idUsuarioCliente = entrada.idUsuarioCliente;
        idUsuarioDueno = vinculoValido.idUsuario;
      }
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
      idUsuarioDueno = usuario.idUsuario;
    }

    const idEstado = await ticketsRepository.idEstadoPorCodigo(ESTADO_INICIAL);
    if (!idEstado) {
      /* Catalogo incompleto: es un error de configuracion, no del cliente. */
      throw new Error(`No existe el estado inicial de ticket "${ESTADO_INICIAL}"`);
    }

    const codigoCliente = await ticketsRepository.codigoCliente(idCliente);
    if (!codigoCliente) {
      throw new BadRequestError('El cliente indicado no existe');
    }

    /* Resolucion del area:
       - Si viene un UUID explicito (agente o usuario de cliente eligiendo otra
         area): se valida que exista y este activa.
       - Si viene `null`: queda sin area.
       - Si se omite (`undefined`) y es usuario de cliente: toma su area
         predeterminada activa (si tiene). */
    let idArea: string | null = null;
    if (entrada.idArea !== undefined) {
      if (entrada.idArea !== null) {
        await areasService.validarActiva(entrada.idArea, 'idArea');
      }
      idArea = entrada.idArea;
    } else if (!esInterno && usuario.areaPredeterminada) {
      idArea = usuario.areaPredeterminada.idArea;
    }

    const tipoIncidencia = entrada.tipoIncidencia ?? null;

    /* Todo en una transaccion: si el vinculo de los adjuntos falla, el ticket
       no queda creado. Al reves habria tickets a los que el usuario cree
       haberle adjuntado algo. */
    const creado = await withTransaction(async (cliente) => {
      const nuevo = await ticketsRepository.crear(
        {
          idCliente,
          idEstadoTicket: idEstado,
          /* La FK compuesta de la base exige que este vinculo pertenezca al
             mismo partner del ticket; por eso ambos salen del mismo vinculo. */
          idUsuarioCliente,
          idArea,
          tipoIncidencia,
          titulo: entrada.titulo,
          descripcion: entrada.descripcion,
          prioridad: entrada.prioridad,
        },
        cliente,
      );

      await archivosService.vincular(cliente, {
        actor: usuario,
        idArchivos: entrada.idArchivos,
        idTicket: nuevo.idTicket,
        codigoCliente,
        idCliente,
      });

      if (tipoIncidencia === 'hardware' && idUsuarioDueno !== null) {
        await ticketsRepository.impactarActivoDeHardware(
          {
            idTicket: nuevo.idTicket,
            numero: nuevo.numero,
            titulo: entrada.titulo,
            descripcion: entrada.descripcion,
            prioridad: entrada.prioridad,
            idUsuarioDueno,
            registradoPor: usuario.idUsuario,
          },
          cliente,
        );
      }

      return nuevo;
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: usuario.idUsuario,
      entidad: 'tickets',
      idEntidad: creado.idTicket,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        numero: creado.numero,
        idCliente,
        ...(entrada.idArchivos.length > 0 ? { adjuntos: entrada.idArchivos.length } : {}),
      },
    });

    return creado;
  },

  /**
   * Actualizacion parcial: estado, prioridad y asignacion.
   *
   * Es todo o nada (un solo UPDATE): si algo falla, no queda nada aplicado.
   * Devuelve el detalle completo ya actualizado, con las transiciones nuevas,
   * para que el panel no tenga que hacer un GET y mostrar datos viejos en el
   * medio.
   */
  async actualizar(
    usuario: UsuarioAutenticado,
    idTicket: string,
    entrada: ActualizarTicketEntrada,
    contexto: { ip?: string | undefined; requestId: string },
  ): Promise<TicketDetalleConAcciones> {
    const esAgente = usuario.idAgente !== null;

    /* Lectura con alcance: si esta fuera, 404 y no se filtra que existe. */
    const actual = await ticketsRepository.obtenerPorId(
      idTicket,
      usuario.partnersHabilitados,
      alcanceUsuarioCliente(usuario),
    );
    if (!actual) throw new NotFoundError('Ticket no encontrado');

    /* Prioridad, asignacion, area, dueno y tipo son gestion interna (A.5.15, menor privilegio). */
    if (
      !esAgente &&
      (entrada.prioridad !== undefined ||
        entrada.idAgente !== undefined ||
        entrada.idArea !== undefined ||
        entrada.idUsuarioCliente !== undefined ||
        entrada.tipoIncidencia !== undefined)
    ) {
      auditar({
        accion: 'permiso.denegado',
        idUsuario: usuario.idUsuario,
        entidad: 'tickets',
        idEntidad: idTicket,
        resultado: 'fallo',
        ip: contexto.ip,
        requestId: contexto.requestId,
        metadatos: { motivo: 'usuario de cliente intento cambiar prioridad o asignacion' },
      });
      throw new ForbiddenError(
        'Solo un agente puede cambiar la prioridad o la asignacion',
      );
    }

    /* --- Estado: se valida contra la maquina de estados ------------------ */
    let idEstadoTicket: string | undefined;
    let estadoEsFinal: boolean | undefined;

    if (entrada.estado !== undefined) {
      if (!esEstadoConocido(actual.estado)) {
        throw new ConflictError(
          `El ticket esta en el estado "${actual.estado}", que no admite transiciones`,
        );
      }

      /* 409 y no 400: el cuerpo es valido, lo que no encaja es el estado
         actual del recurso. Un 400 diria "mandaste mal la peticion", y no es
         eso: la misma peticion seria valida con el ticket en otro estado. */
      if (!esTransicionValida(actual.estado, entrada.estado, esAgente)) {
        auditar({
          accion: 'permiso.denegado',
          idUsuario: usuario.idUsuario,
          entidad: 'tickets',
          idEntidad: idTicket,
          resultado: 'fallo',
          ip: contexto.ip,
          requestId: contexto.requestId,
          metadatos: {
            motivo: 'transicion de estado no permitida',
            desde: actual.estado,
            hacia: entrada.estado,
          },
        });
        throw new ConflictError(
          `No se puede pasar de "${actual.estado}" a "${entrada.estado}"`,
        );
      }

      const catalogo = await ticketsRepository.catalogoEstados();
      const destino = catalogo.find((e) => e.codigo === entrada.estado);
      if (!destino) {
        throw new ConflictError(`El estado "${entrada.estado}" no esta activo`);
      }
      idEstadoTicket = destino.idEstado;
      estadoEsFinal = destino.esFinal;
    }

    /* --- Asignacion ------------------------------------------------------ */
    if (entrada.idAgente) {
      const existe = await ticketsRepository.agenteActivo(entrada.idAgente);
      if (!existe) {
        throw new BadRequestError('El agente indicado no existe o esta inactivo');
      }
    }

    if (entrada.idArea !== undefined && entrada.idArea !== null) {
      await areasService.validarActiva(entrada.idArea, 'idArea');
    }

    let idUsuarioDuenoFinal: string | null = actual.solicitante?.idUsuario ?? null;
    if (entrada.idUsuarioCliente !== undefined) {
      if (entrada.idUsuarioCliente === null) {
        idUsuarioDuenoFinal = null;
      } else {
        const vinculoValido = await ticketsRepository.usuarioClienteDePartner(
          entrada.idUsuarioCliente,
          actual.idCliente,
        );
        if (!vinculoValido) {
          throw new BadRequestError(
            'El usuario dueño del ticket no existe o no pertenece al cliente del ticket',
          );
        }
        idUsuarioDuenoFinal = vinculoValido.idUsuario;
      }
    }

    const aplicado = await ticketsRepository.actualizar(idTicket, {
      idEstadoTicket,
      estadoEsFinal,
      prioridad: entrada.prioridad,
      idAgente: entrada.idAgente,
      idArea: entrada.idArea,
      idUsuarioCliente: entrada.idUsuarioCliente,
      tipoIncidencia: entrada.tipoIncidencia,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      /* El ticket existe (se leyo arriba) y no se actualizo ninguna fila: la
         unica causa posible es que el testigo de concurrencia no coincida. */
      throw new ConflictError(
        'El ticket fue modificado por otra persona. Recarga y volve a intentar.',
      );
    }

    const tipoFinal =
      entrada.tipoIncidencia !== undefined ? entrada.tipoIncidencia : actual.tipoIncidencia;
    if (tipoFinal === 'hardware' && idUsuarioDuenoFinal !== null && actual.activo === null) {
      await ticketsRepository.impactarActivoDeHardware({
        idTicket,
        numero: actual.numero,
        titulo: actual.titulo,
        descripcion: actual.descripcion,
        prioridad: entrada.prioridad ?? actual.prioridad,
        idUsuarioDueno: idUsuarioDuenoFinal,
        registradoPor: usuario.idUsuario,
      });
    }

    auditar({
      accion: 'registro.modificado',
      idUsuario: usuario.idUsuario,
      entidad: 'tickets',
      idEntidad: idTicket,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        numero: actual.numero,
        ...(entrada.estado !== undefined
          ? { estadoDesde: actual.estado, estadoHacia: entrada.estado }
          : {}),
        ...(entrada.prioridad !== undefined ? { prioridad: entrada.prioridad } : {}),
        ...(entrada.idAgente !== undefined
          ? { idAgente: entrada.idAgente ?? '(desasignado)' }
          : {}),
      },
    });

    return this.obtener(usuario, idTicket);
  },

  // -------------------------------------------------------------------------
  // Hilo
  // -------------------------------------------------------------------------

  async listarDetalles(
    usuario: UsuarioAutenticado,
    idTicket: string,
    entrada: { pagina: number; porPagina: number },
  ): Promise<{
    items: (DetalleTicket & { adjuntos: AdjuntoListado[] })[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    /* Verifica alcance antes de leer el hilo: sin esto se podrian leer los
       comentarios de un ticket ajeno conociendo su UUID. */
    const ticket = await ticketsRepository.obtenerPorId(
      idTicket,
      usuario.partnersHabilitados,
      alcanceUsuarioCliente(usuario),
    );
    if (!ticket) throw new NotFoundError('Ticket no encontrado');

    const esAgente = usuario.idAgente !== null;

    const { total, items } = await ticketsRepository.listarDetalles(
      idTicket,
      esAgente,
      entrada.porPagina,
      (entrada.pagina - 1) * entrada.porPagina,
    );

    /* Una sola consulta de adjuntos para todo el hilo, repartida despues por
       entrada: una por entrada seria N+1 sobre una pantalla que se abre todo
       el tiempo. Los que cuelgan del ticket (idDetalle null) no entran en
       ninguna entrada: el panel los muestra desde `adjuntos` del detalle. */
    const todos = await archivosService.deTicket(idTicket, esAgente);
    const porDetalle = new Map<string, AdjuntoListado[]>();
    for (const a of todos) {
      if (a.idDetalle === null) continue;
      const lista = porDetalle.get(a.idDetalle);
      if (lista) lista.push(a);
      else porDetalle.set(a.idDetalle, [a]);
    }

    return {
      items: items.map((d) => ({ ...d, adjuntos: porDetalle.get(d.idDetalle) ?? [] })),
      paginacion: paginar(entrada.pagina, entrada.porPagina, total),
    };
  },

  async crearDetalle(
    usuario: UsuarioAutenticado,
    idTicket: string,
    entrada: CrearDetalleEntrada,
    contexto: { ip?: string | undefined; requestId: string },
  ): Promise<{ idDetalle: string }> {
    const ticket = await ticketsRepository.obtenerPorId(
      idTicket,
      usuario.partnersHabilitados,
      alcanceUsuarioCliente(usuario),
    );
    if (!ticket) throw new NotFoundError('Ticket no encontrado');

    const esAgente = usuario.idAgente !== null;

    /* Un usuario de cliente no puede dejar notas internas ni marcar algo como
       resolucion: se fuerza, no se rechaza, para que el campo de mas no le
       haga fallar el envio de un comentario legitimo. */
    const esInterno = esAgente ? entrada.esInterno : false;
    const tipo = esAgente ? entrada.tipo : 'mensaje';

    const creado = await withTransaction(async (cliente) => {
      const nuevo = await ticketsRepository.crearDetalle(
        {
          idTicket,
          idAutor: usuario.idUsuario,
          cuerpo: entrada.cuerpo,
          esInterno,
          tipo,
          idCitado: entrada.idCitado ?? null,
        },
        cliente,
      );

      /* El INSERT valida en su WHERE que el citado sea de este ticket. Si no
         devolvio fila, se corta antes de mover ningun archivo. */
      if (!nuevo) return null;

      await archivosService.vincular(cliente, {
        actor: usuario,
        idArchivos: entrada.idArchivos,
        idTicket,
        codigoCliente: ticket.codigoCliente,
        idCliente: ticket.idCliente,
        idDetalle: nuevo.idDetalle,
      });

      return nuevo;
    });

    if (!creado) {
      throw new BadRequestError('El detalle citado no pertenece a este ticket');
    }

    auditar({
      accion: 'registro.creado',
      idUsuario: usuario.idUsuario,
      entidad: 'detalle_tickets',
      idEntidad: creado.idDetalle,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        idTicket,
        numero: ticket.numero,
        esInterno,
        tipo,
        ...(entrada.idArchivos.length > 0 ? { adjuntos: entrada.idArchivos.length } : {}),
      },
    });

    return creado;
  },
};
