/**
 * Capa de datos de tickets.
 *
 * Punto clave de seguridad: el filtro de alcance (`partnersHabilitados`) se
 * aplica DENTRO del SQL, no en el servicio ni en el controlador. Si el filtro
 * viviera mas arriba, cualquier consulta nueva que se olvide de aplicarlo
 * abriria una fuga de datos entre clientes.
 *
 * ISO 27001 A.8.3 (restriccion de acceso a la informacion) y A.8.11
 * (enmascaramiento): un usuario de cliente no puede leer tickets de otro
 * cliente ni cambiando el UUID en la URL (IDOR).
 */
import { query } from '../config/db.js';

export interface TicketListado {
  idTicket: string;
  numero: string;
  titulo: string;
  prioridad: string;
  /** Codigo estable (`nuevo`, `en_progreso`...). Es lo que acepta el filtro. */
  estado: string;
  /** Texto para mostrar. Nunca usarlo para logica: cambia sin aviso. */
  estadoDescripcion: string;
  cliente: string;
  fechaCreacion: string;
  fechaCierre: string | null;
}

export interface TicketDetalle extends TicketListado {
  descripcion: string;
  idCliente: string;
  idAgente: string | null;
}

export interface FiltroTickets {
  /** Vacio = usuario interno, ve todos los clientes. */
  partnersHabilitados: string[];
  estado?: string | undefined;
  idCliente?: string | undefined;
  limite: number;
  desplazamiento: number;
}

export interface NuevoTicket {
  idCliente: string;
  idEstadoTicket: string;
  idUsuarioCliente: string | null;
  titulo: string;
  descripcion: string;
  prioridad: string;
}

export const ticketsRepository = {
  async listar(filtro: FiltroTickets): Promise<{ total: number; items: TicketListado[] }> {
    /* $1 = null para usuarios internos (sin restriccion de alcance);
       un array de UUID para usuarios de cliente. */
    const alcance = filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null;

    const { rows } = await query<{
      total: string;
      id_ticket: string;
      numero: string;
      titulo: string;
      prioridad: string;
      estado: string;
      estado_descripcion: string;
      cliente: string;
      fecha_creacion: string;
      fecha_cierre: string | null;
    }>(
      `SELECT count(*) OVER () AS total,
              t.id_ticket,
              t.numero::text    AS numero,
              t.titulo,
              t.prioridad::text AS prioridad,
              e.codigo          AS estado,
              e.descripcion     AS estado_descripcion,
              p.razon_social    AS cliente,
              t.fecha_creacion,
              t.fecha_cierre
         FROM tickets t
         JOIN estados_tickets e ON e.id_estado_ticket = t.id_estado_ticket
         JOIN partners p        ON p.id_partner = t.id_cliente
        WHERE ($1::uuid[] IS NULL OR t.id_cliente = ANY($1::uuid[]))
          AND ($2::text IS NULL OR e.codigo = $2)
          AND ($3::uuid IS NULL OR t.id_cliente = $3)
        ORDER BY t.fecha_creacion DESC
        LIMIT $4 OFFSET $5`,
      [alcance, filtro.estado ?? null, filtro.idCliente ?? null, filtro.limite, filtro.desplazamiento],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idTicket: f.id_ticket,
        numero: f.numero,
        titulo: f.titulo,
        prioridad: f.prioridad,
        estado: f.estado,
        estadoDescripcion: f.estado_descripcion,
        cliente: f.cliente,
        fechaCreacion: f.fecha_creacion,
        fechaCierre: f.fecha_cierre,
      })),
    };
  },

  /** Devuelve null tanto si no existe como si esta fuera del alcance. */
  async obtenerPorId(
    idTicket: string,
    partnersHabilitados: string[],
  ): Promise<TicketDetalle | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rows } = await query<{
      id_ticket: string;
      numero: string;
      titulo: string;
      descripcion: string;
      prioridad: string;
      estado: string;
      estado_descripcion: string;
      cliente: string;
      id_cliente: string;
      id_agente: string | null;
      fecha_creacion: string;
      fecha_cierre: string | null;
    }>(
      `SELECT t.id_ticket,
              t.numero::text    AS numero,
              t.titulo,
              t.descripcion,
              t.prioridad::text AS prioridad,
              e.codigo          AS estado,
              e.descripcion     AS estado_descripcion,
              p.razon_social    AS cliente,
              t.id_cliente,
              t.id_agente,
              t.fecha_creacion,
              t.fecha_cierre
         FROM tickets t
         JOIN estados_tickets e ON e.id_estado_ticket = t.id_estado_ticket
         JOIN partners p        ON p.id_partner = t.id_cliente
        WHERE t.id_ticket = $1
          AND ($2::uuid[] IS NULL OR t.id_cliente = ANY($2::uuid[]))`,
      [idTicket, alcance],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      idTicket: f.id_ticket,
      numero: f.numero,
      titulo: f.titulo,
      descripcion: f.descripcion,
      prioridad: f.prioridad,
      estado: f.estado,
      estadoDescripcion: f.estado_descripcion,
      cliente: f.cliente,
      idCliente: f.id_cliente,
      idAgente: f.id_agente,
      fechaCreacion: f.fecha_creacion,
      fechaCierre: f.fecha_cierre,
    };
  },

  async crear(datos: NuevoTicket): Promise<{ idTicket: string; numero: string }> {
    const { rows } = await query<{ id_ticket: string; numero: string }>(
      `INSERT INTO tickets
              (id_cliente, id_estado_ticket, id_usuario_cliente, titulo, descripcion, prioridad)
       VALUES ($1, $2, $3, $4, $5, $6::prioridad_ticket)
       RETURNING id_ticket, numero::text AS numero`,
      [
        datos.idCliente,
        datos.idEstadoTicket,
        datos.idUsuarioCliente,
        datos.titulo,
        datos.descripcion,
        datos.prioridad,
      ],
    );

    const f = rows[0];
    if (!f) throw new Error('INSERT de ticket no devolvio fila');
    return { idTicket: f.id_ticket, numero: f.numero };
  },

  /** id del estado inicial, para no hardcodear UUIDs en el codigo. */
  async idEstadoPorCodigo(codigo: string): Promise<string | null> {
    const { rows } = await query<{ id_estado_ticket: string }>(
      `SELECT id_estado_ticket FROM estados_tickets WHERE codigo = $1 AND activo`,
      [codigo],
    );
    return rows[0]?.id_estado_ticket ?? null;
  },
};
