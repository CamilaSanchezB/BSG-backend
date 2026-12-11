/**
 * Capa de datos de tickets.
 *
 * Punto clave de seguridad: el filtro de alcance (`partnersHabilitados`) se
 * aplica DENTRO del SQL, no en el servicio ni en el controlador. Si el filtro
 * viviera mas arriba, cualquier consulta nueva que se olvide de aplicarlo
 * abriria una fuga de datos entre clientes.
 *
 * Lo mismo vale para las notas internas del hilo: se filtran en la consulta,
 * asi que nunca llegan al navegador de un usuario de cliente. Mandarlas y
 * esconderlas en la UI no seria un control.
 *
 * ISO 27001 A.8.3 (restriccion de acceso a la informacion) y A.8.11
 * (enmascaramiento): un usuario de cliente no puede leer tickets de otro
 * cliente ni cambiando el UUID en la URL (IDOR).
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';
import type { AreaResumen } from '../types/auth.js';

/**
 * Permite correr una consulta dentro de una transaccion o fuera de ella.
 *
 * El alta de un ticket con adjuntos tiene que ser atomica: si el vinculo de
 * los archivos falla, el ticket no debe quedar creado. Por eso estos dos
 * metodos aceptan un cliente opcional.
 */
function ejecutar(cliente: PoolClient | undefined) {
  return cliente
    ? <T extends Record<string, unknown>>(sql: string, params: readonly unknown[]) =>
        cliente.query<T>(sql, params as unknown[])
    : query;
}

export interface AgenteAsignado {
  idAgente: string;
  nombre: string;
}

export interface SolicitanteTicket {
  idUsuarioCliente: string;
  idUsuario: string;
  nombre: string;
}

export interface ActivoDeTicket {
  idActivo: string;
  codigo: string;
  nombre: string;
}

export type TipoIncidenciaTicket = 'software' | 'hardware';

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
  /** Usuario de cliente dueno del ticket; null si no tiene dueno asignado. */
  solicitante: SolicitanteTicket | null;
  agente: AgenteAsignado | null;
  area: AreaResumen | null;
  tipoIncidencia: TipoIncidenciaTicket | null;
  activo: ActivoDeTicket | null;
  fechaCreacion: string;
  fechaCierre: string | null;
}

export interface TicketDetalle extends TicketListado {
  descripcion: string;
  idCliente: string;
  /** `codigo` del partner: lo necesita la ruta de almacenamiento. */
  codigoCliente: string;
  /** Testigo de concurrencia: se manda de vuelta en el PATCH. */
  fechaActualizacion: string;
}

export interface FiltroTickets {
  /** Vacio = usuario interno, ve todos los clientes. */
  partnersHabilitados: string[];
  /**
   * Cuando un usuario de cliente NO tiene permiso `tickets_cliente`, solo
   * puede ver los tickets creados por sus propios vinculos `usuarios_clientes`.
   * `null` / `undefined` = sin restriccion de autor (usuario interno o con
   * permiso `tickets_cliente`).
   */
  usuariosClienteHabilitados?: string[] | null | undefined;
  busqueda?: string | undefined;
  estado?: string | undefined;
  prioridad?: string | undefined;
  idCliente?: string | undefined;
  idAgente?: string | undefined;
  idArea?: string | undefined;
  tipoIncidencia?: TipoIncidenciaTicket | undefined;
  limite: number;
  desplazamiento: number;
}

export interface NuevoTicket {
  idCliente: string;
  idEstadoTicket: string;
  idUsuarioCliente: string | null;
  idArea: string | null;
  tipoIncidencia: TipoIncidenciaTicket | null;
  titulo: string;
  descripcion: string;
  prioridad: string;
}

export interface CambiosTicket {
  /** uuid del estado destino, ya resuelto desde su codigo. */
  idEstadoTicket?: string | undefined;
  /** `es_final` del estado destino: decide si se completa fecha_cierre. */
  estadoEsFinal?: boolean | undefined;
  prioridad?: string | undefined;
  /** Presente = se toca la asignacion. null = desasignar. */
  idAgente?: string | null | undefined;
  /** Presente = se toca el area. null = quitar area. */
  idArea?: string | null | undefined;
  /** Presente = se toca el dueno del ticket. null = quitar dueno. */
  idUsuarioCliente?: string | null | undefined;
  /** Presente = se toca software/hardware. null = limpiar. */
  tipoIncidencia?: TipoIncidenciaTicket | null | undefined;
  /** Si viene, la fila solo se actualiza si no cambio desde entonces. */
  fechaActualizacionEsperada?: string | undefined;
}

export interface DetalleTicket {
  idDetalle: string;
  cuerpo: string;
  tipo: string;
  esInterno: boolean;
  idCitado: string | null;
  autor: { idUsuario: string; nombre: string };
  fechaCreacion: string;
}

/* Columnas comunes del listado y del detalle, para que no se desincronicen. */
const SELECT_TICKET = `
              t.id_ticket,
              t.numero::text    AS numero,
              t.titulo,
              t.prioridad::text AS prioridad,
              e.codigo          AS estado,
              e.descripcion     AS estado_descripcion,
              p.razon_social    AS cliente,
              t.id_usuario_cliente,
              uc.id_usuario     AS solicitante_id_usuario,
              uuc.nombre        AS solicitante_nombre,
              t.id_agente,
              ua.nombre         AS agente_nombre,
              t.id_area,
              ar.nombre         AS area_nombre,
              t.tipo_incidencia,
              t.id_activo,
              act.codigo        AS activo_codigo,
              act.nombre        AS activo_nombre,
              t.fecha_creacion,
              t.fecha_cierre`;

const FROM_TICKET = `
         FROM tickets t
         JOIN estados_tickets e ON e.id_estado_ticket = t.id_estado_ticket
         JOIN partners p        ON p.id_partner = t.id_cliente
         LEFT JOIN usuarios_clientes uc ON uc.id_usuario_cliente = t.id_usuario_cliente
         LEFT JOIN usuarios uuc         ON uuc.id_usuario = uc.id_usuario
         LEFT JOIN agentes ag   ON ag.id_agente = t.id_agente
         LEFT JOIN usuarios ua  ON ua.id_usuario = ag.id_usuario
         LEFT JOIN areas ar     ON ar.id_area = t.id_area
         LEFT JOIN activos act  ON act.id_activo = t.id_activo`;

interface FilaTicket {
  id_ticket: string;
  numero: string;
  titulo: string;
  prioridad: string;
  estado: string;
  estado_descripcion: string;
  cliente: string;
  id_usuario_cliente: string | null;
  solicitante_id_usuario: string | null;
  solicitante_nombre: string | null;
  id_agente: string | null;
  agente_nombre: string | null;
  id_area: string | null;
  area_nombre: string | null;
  tipo_incidencia: TipoIncidenciaTicket | null;
  id_activo: string | null;
  activo_codigo: string | null;
  activo_nombre: string | null;
  /* node-postgres convierte timestamptz a Date. Se declara asi y se
     serializa explicitamente en el mapeo, en lugar de confiar en que
     JSON.stringify lo resuelva por casualidad. */
  fecha_creacion: Date;
  fecha_cierre: Date | null;
}

function mapearListado(f: FilaTicket): TicketListado {
  return {
    idTicket: f.id_ticket,
    numero: f.numero,
    titulo: f.titulo,
    prioridad: f.prioridad,
    estado: f.estado,
    estadoDescripcion: f.estado_descripcion,
    cliente: f.cliente,
    solicitante:
      f.id_usuario_cliente && f.solicitante_id_usuario && f.solicitante_nombre
        ? {
            idUsuarioCliente: f.id_usuario_cliente,
            idUsuario: f.solicitante_id_usuario,
            nombre: f.solicitante_nombre,
          }
        : null,
    /* Solo se arma el objeto si hay agente Y se pudo resolver su nombre. */
    agente:
      f.id_agente && f.agente_nombre
        ? { idAgente: f.id_agente, nombre: f.agente_nombre }
        : null,
    area:
      f.id_area && f.area_nombre
        ? { idArea: f.id_area, nombre: f.area_nombre }
        : null,
    tipoIncidencia: f.tipo_incidencia,
    activo:
      f.id_activo && f.activo_codigo && f.activo_nombre
        ? { idActivo: f.id_activo, codigo: f.activo_codigo, nombre: f.activo_nombre }
        : null,
    fechaCreacion: f.fecha_creacion.toISOString(),
    fechaCierre: f.fecha_cierre?.toISOString() ?? null,
  };
}

export const ticketsRepository = {
  async listar(filtro: FiltroTickets): Promise<{ total: number; items: TicketListado[] }> {
    /* $1 = null para usuarios internos (sin restriccion de alcance);
       un array de UUID para usuarios de cliente. */
    const alcance = filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null;
    const alcanceUsuario =
      filtro.usuariosClienteHabilitados !== undefined &&
      filtro.usuariosClienteHabilitados !== null
        ? filtro.usuariosClienteHabilitados
        : null;
    const patron = filtro.busqueda
      ? `%${filtro.busqueda.replace(/([\\%_])/g, '\\$1')}%`
      : null;
    const soloSinAsignar = filtro.idAgente === 'sin_asignar';
    const idAgenteUuid =
      filtro.idAgente && filtro.idAgente !== 'sin_asignar' ? filtro.idAgente : null;

    const { rows } = await query<FilaTicket & { total: string }>(
      `SELECT count(*) OVER () AS total,${SELECT_TICKET}
       ${FROM_TICKET}
        WHERE ($1::uuid[] IS NULL OR t.id_cliente = ANY($1::uuid[]))
          AND ($2::uuid[] IS NULL OR t.id_usuario_cliente = ANY($2::uuid[]))
          AND ($3::text IS NULL OR e.codigo = $3)
          AND ($4::uuid IS NULL OR t.id_cliente = $4)
          AND ($5::text IS NULL OR t.prioridad::text = $5)
          AND ($6::boolean = false OR t.id_agente IS NULL)
          AND ($7::uuid IS NULL OR t.id_agente = $7)
          AND ($8::uuid IS NULL OR t.id_area = $8)
          AND ($9::text IS NULL OR t.tipo_incidencia = $9)
          AND ($10::text IS NULL
               OR t.titulo ILIKE $10 ESCAPE '\\'
               OR t.numero::text ILIKE $10 ESCAPE '\\'
               OR p.razon_social ILIKE $10 ESCAPE '\\')
        ORDER BY t.fecha_creacion DESC
        LIMIT $11 OFFSET $12`,
      [
        alcance,
        alcanceUsuario,
        filtro.estado ?? null,
        filtro.idCliente ?? null,
        filtro.prioridad ?? null,
        soloSinAsignar,
        idAgenteUuid,
        filtro.idArea ?? null,
        filtro.tipoIncidencia ?? null,
        patron,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(mapearListado),
    };
  },

  /** Devuelve null tanto si no existe como si esta fuera del alcance. */
  async obtenerPorId(
    idTicket: string,
    partnersHabilitados: string[],
    usuariosClienteHabilitados?: string[] | null,
  ): Promise<TicketDetalle | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;
    const alcanceUsuario =
      usuariosClienteHabilitados !== undefined && usuariosClienteHabilitados !== null
        ? usuariosClienteHabilitados
        : null;

    const { rows } = await query<
      FilaTicket & {
        descripcion: string;
        id_cliente: string;
        codigo_cliente: string;
        fecha_actualizacion: Date;
      }
    >(
      `SELECT ${SELECT_TICKET},
              t.descripcion,
              t.id_cliente,
              p.codigo AS codigo_cliente,
              -- Truncado a milisegundos a proposito: timestamptz guarda
              -- microsegundos, pero un Date de JavaScript solo llega al
              -- milisegundo. Sin truncar, el valor que el cliente devuelve
              -- nunca coincidiria con el guardado y todo PATCH con testigo
              -- de concurrencia daria 409.
              date_trunc('milliseconds', t.fecha_actualizacion) AS fecha_actualizacion
       ${FROM_TICKET}
        WHERE t.id_ticket = $1
          AND ($2::uuid[] IS NULL OR t.id_cliente = ANY($2::uuid[]))
          AND ($3::uuid[] IS NULL OR t.id_usuario_cliente = ANY($3::uuid[]))`,
      [idTicket, alcance, alcanceUsuario],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      ...mapearListado(f),
      descripcion: f.descripcion,
      idCliente: f.id_cliente,
      codigoCliente: f.codigo_cliente,
      fechaActualizacion: f.fecha_actualizacion.toISOString(),
    };
  },

  async crear(
    datos: NuevoTicket,
    cliente?: PoolClient,
  ): Promise<{ idTicket: string; numero: string }> {
    const { rows } = await ejecutar(cliente)<{ id_ticket: string; numero: string }>(
      `INSERT INTO tickets
              (id_cliente, id_estado_ticket, id_usuario_cliente, id_area, tipo_incidencia, titulo, descripcion, prioridad)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::prioridad_ticket)
       RETURNING id_ticket, numero::text AS numero`,
      [
        datos.idCliente,
        datos.idEstadoTicket,
        datos.idUsuarioCliente,
        datos.idArea,
        datos.tipoIncidencia,
        datos.titulo,
        datos.descripcion,
        datos.prioridad,
      ],
    );

    const f = rows[0];
    if (!f) throw new Error('INSERT de ticket no devolvio fila');
    return { idTicket: f.id_ticket, numero: f.numero };
  },

  /**
   * Actualizacion parcial, todo o nada (es un unico UPDATE).
   *
   * Devuelve false si no se actualizo ninguna fila, que con el ticket ya
   * validado por el servicio significa una sola cosa: `fecha_actualizacion`
   * cambio entre la lectura y la escritura, o sea que otro lo modifico
   * mientras tanto. El servicio lo traduce a 409.
   *
   * `fecha_cierre` se deriva de `es_final` del estado destino y no de una
   * lista en el codigo: la base sigue siendo la unica autoridad sobre que
   * estado cierra un ticket. Al reabrir (salir de un estado final) se limpia.
   */
  async actualizar(idTicket: string, cambios: CambiosTicket): Promise<boolean> {
    const tocaAgente = cambios.idAgente !== undefined;
    const tocaArea = cambios.idArea !== undefined;
    const tocaUsuarioCliente = cambios.idUsuarioCliente !== undefined;
    const tocaTipoIncidencia = cambios.tipoIncidencia !== undefined;

    const { rowCount } = await query(
      `UPDATE tickets t
          SET id_estado_ticket   = coalesce($2::uuid, t.id_estado_ticket),
              prioridad          = coalesce($3::prioridad_ticket, t.prioridad),
              id_agente          = CASE WHEN $4::boolean  THEN $5::uuid  ELSE t.id_agente END,
              id_area            = CASE WHEN $8::boolean  THEN $9::uuid  ELSE t.id_area END,
              id_usuario_cliente = CASE WHEN $10::boolean THEN $11::uuid ELSE t.id_usuario_cliente END,
              tipo_incidencia    = CASE WHEN $12::boolean THEN $13::text ELSE t.tipo_incidencia END,
              fecha_cierre       = CASE
                                     WHEN $2::uuid IS NULL     THEN t.fecha_cierre
                                     WHEN $6::boolean           THEN coalesce(t.fecha_cierre, now())
                                     ELSE NULL
                                   END
        WHERE t.id_ticket = $1
          AND ($7::timestamptz IS NULL
               OR date_trunc('milliseconds', t.fecha_actualizacion)
                  = date_trunc('milliseconds', $7::timestamptz))`,
      [
        idTicket,
        cambios.idEstadoTicket ?? null,
        cambios.prioridad ?? null,
        tocaAgente,
        tocaAgente ? cambios.idAgente : null,
        cambios.estadoEsFinal ?? false,
        cambios.fechaActualizacionEsperada ?? null,
        tocaArea,
        tocaArea ? cambios.idArea : null,
        tocaUsuarioCliente,
        tocaUsuarioCliente ? cambios.idUsuarioCliente : null,
        tocaTipoIncidencia,
        tocaTipoIncidencia ? cambios.tipoIncidencia : null,
      ],
    );

    return (rowCount ?? 0) > 0;
  },

  /** Verifica que el vinculo `usuarios_clientes` exista, este activo y pertenezca al partner. */
  async usuarioClienteDePartner(
    idUsuarioCliente: string,
    idCliente: string,
  ): Promise<{ idUsuario: string } | null> {
    const { rows } = await query<{ id_usuario: string }>(
      `SELECT uc.id_usuario
         FROM usuarios_clientes uc
         JOIN usuarios u ON u.id_usuario = uc.id_usuario
        WHERE uc.id_usuario_cliente = $1
          AND uc.id_cliente = $2
          AND u.activo`,
      [idUsuarioCliente, idCliente],
    );
    return rows[0] ? { idUsuario: rows[0].id_usuario } : null;
  },

  /**
   * Si un ticket de hardware tiene dueno (`idUsuarioDueno`) y ese usuario
   * tiene un activo imputado (`activos.id_responsable`), vincula el activo al
   * ticket, registra un mantenimiento correctivo y pasa el activo a
   * `en_reparacion` si estaba disponible o asignado. Idempotente por ticket.
   */
  async impactarActivoDeHardware(
    datos: {
      idTicket: string;
      numero: string;
      titulo: string;
      descripcion: string;
      prioridad: string;
      idUsuarioDueno: string;
      registradoPor: string;
    },
    cliente?: PoolClient,
  ): Promise<string | null> {
    const run = ejecutar(cliente);

    const yaExiste = await run<{ id_mantenimiento: string }>(
      `SELECT id_mantenimiento FROM activos_mantenimientos WHERE id_ticket = $1 LIMIT 1`,
      [datos.idTicket],
    );
    if (yaExiste.rows.length > 0) return null;

    const act = await run<{ id_activo: string; estado: string }>(
      `SELECT id_activo, estado
         FROM activos
        WHERE id_responsable = $1
          AND activo = true
        ORDER BY (estado = 'asignado') DESC, fecha_actualizacion DESC
        LIMIT 1`,
      [datos.idUsuarioDueno],
    );
    const activo = act.rows[0];
    if (!activo) return null;

    await run(`UPDATE tickets SET id_activo = $2 WHERE id_ticket = $1`, [
      datos.idTicket,
      activo.id_activo,
    ]);

    const tituloMant = `Ticket #${datos.numero}: ${datos.titulo}`.slice(0, 160);
    await run(
      `INSERT INTO activos_mantenimientos
              (id_activo, tipo, estado, prioridad, titulo, descripcion, fecha_inicio, creado_por, id_ticket)
       VALUES ($1, 'correctivo', 'en_curso', $2, $3, $4, CURRENT_DATE, $5, $6)`,
      [
        activo.id_activo,
        datos.prioridad,
        tituloMant,
        datos.descripcion,
        datos.registradoPor,
        datos.idTicket,
      ],
    );

    if (activo.estado === 'disponible' || activo.estado === 'asignado') {
      await run(
        `UPDATE activos SET estado = 'en_reparacion' WHERE id_activo = $1`,
        [activo.id_activo],
      );
    }

    return activo.id_activo;
  },

  /** Catalogo de estados activos, para resolver codigos y descripciones. */
  async catalogoEstados(): Promise<
    { idEstado: string; codigo: string; descripcion: string; esFinal: boolean }[]
  > {
    const { rows } = await query<{
      id_estado_ticket: string;
      codigo: string;
      descripcion: string;
      es_final: boolean;
    }>(
      `SELECT id_estado_ticket, codigo, descripcion, es_final
         FROM estados_tickets
        WHERE activo
        ORDER BY orden`,
    );
    return rows.map((f) => ({
      idEstado: f.id_estado_ticket,
      codigo: f.codigo,
      descripcion: f.descripcion,
      esFinal: f.es_final,
    }));
  },

  /** `codigo` del partner: lo necesita la ruta de almacenamiento. */
  async codigoCliente(idCliente: string): Promise<string | null> {
    const { rows } = await query<{ codigo: string }>(
      `SELECT codigo FROM partners WHERE id_partner = $1`,
      [idCliente],
    );
    return rows[0]?.codigo ?? null;
  },

  /** id del estado inicial, para no hardcodear UUIDs en el codigo. */
  async idEstadoPorCodigo(codigo: string): Promise<string | null> {
    const { rows } = await query<{ id_estado_ticket: string }>(
      `SELECT id_estado_ticket FROM estados_tickets WHERE codigo = $1 AND activo`,
      [codigo],
    );
    return rows[0]?.id_estado_ticket ?? null;
  },

  /** true si el agente existe y esta activo: se valida antes de asignar. */
  async agenteActivo(idAgente: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM agentes WHERE id_agente = $1 AND activo`,
      [idAgente],
    );
    return (rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------------
  // Hilo (detalle_tickets)
  // -------------------------------------------------------------------------

  /**
   * Hilo del ticket. `esAgente = false` excluye las notas internas EN LA
   * CONSULTA: no salen de la base, asi que no hay forma de que el navegador
   * del cliente las reciba.
   */
  async listarDetalles(
    idTicket: string,
    esAgente: boolean,
    limite: number,
    desplazamiento: number,
  ): Promise<{ total: number; items: DetalleTicket[] }> {
    const { rows } = await query<{
      total: string;
      id_detalle_ticket: string;
      descripcion: string;
      tipo_detalle: string;
      visibilidad: boolean;
      id_citado: string | null;
      id_autor: string;
      autor_nombre: string;
      fecha_creacion: Date;
    }>(
      `SELECT count(*) OVER () AS total,
              d.id_detalle_ticket,
              d.descripcion,
              d.tipo_detalle::text AS tipo_detalle,
              d.visibilidad,
              d.id_citado,
              d.id_autor,
              u.nombre AS autor_nombre,
              d.fecha_creacion
         FROM detalle_tickets d
         JOIN usuarios u ON u.id_usuario = d.id_autor
        WHERE d.id_ticket = $1
          AND ($2::boolean OR d.visibilidad)
        ORDER BY d.fecha_creacion ASC
        LIMIT $3 OFFSET $4`,
      [idTicket, esAgente, limite, desplazamiento],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idDetalle: f.id_detalle_ticket,
        cuerpo: f.descripcion,
        tipo: f.tipo_detalle,
        /* En la base el campo es `visibilidad` (true = lo ve el cliente). Se
           expone invertido porque "esInterno" se lee sin ambiguedad y un
           booleano llamado "visibilidad" invita a equivocarse de signo. */
        esInterno: !f.visibilidad,
        idCitado: f.id_citado,
        autor: { idUsuario: f.id_autor, nombre: f.autor_nombre },
        fechaCreacion: f.fecha_creacion.toISOString(),
      })),
    };
  },

  /**
   * Agrega una entrada al hilo.
   *
   * Devuelve null si `idCitado` no pertenece a este ticket: la validacion va
   * en el WHERE del INSERT para que no haya ventana entre comprobar y
   * escribir, y para no poder citar un detalle de un ticket ajeno.
   */
  async crearDetalle(datos: {
    idTicket: string;
    idAutor: string;
    cuerpo: string;
    esInterno: boolean;
    tipo: string;
    idCitado: string | null;
  }, cliente?: PoolClient): Promise<{ idDetalle: string } | null> {
    const { rows } = await ejecutar(cliente)<{ id_detalle_ticket: string }>(
      `INSERT INTO detalle_tickets
              (id_ticket, id_autor, descripcion, visibilidad, tipo_detalle, id_citado)
       SELECT $1, $2, $3, $4, $5::tipo_detalle_ticket, $6::uuid
        WHERE $6::uuid IS NULL
           OR EXISTS (
                SELECT 1 FROM detalle_tickets dc
                 WHERE dc.id_detalle_ticket = $6::uuid
                   AND dc.id_ticket = $1
              )
       RETURNING id_detalle_ticket`,
      [
        datos.idTicket,
        datos.idAutor,
        datos.cuerpo,
        /* visibilidad es la inversa de esInterno. */
        !datos.esInterno,
        datos.tipo,
        datos.idCitado,
      ],
    );

    const f = rows[0];
    return f ? { idDetalle: f.id_detalle_ticket } : null;
  },
};
