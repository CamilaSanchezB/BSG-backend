/**
 * Capa de datos de archivos adjuntos.
 *
 * El filtro de alcance de la descarga va DENTRO del SQL, igual que en tickets:
 * un usuario de cliente no puede bajar el adjunto de un ticket ajeno ni
 * conociendo el UUID del archivo (ISO 27001 A.8.3).
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';
import { sqlEtiquetaComprobante } from './comprobantes.repository.js';

export interface ArchivoSubido {
  idArchivo: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
}

export interface AdjuntoListado extends ArchivoSubido {
  /** La entrada del hilo a la que cuelga, o null si cuelga del ticket. */
  idDetalle: string | null;
}

export interface ArchivoParaDescarga extends ArchivoSubido {
  ruta: string;
}

/** Un archivo pendiente, con lo necesario para moverlo y vincularlo. */
export interface ArchivoPendiente {
  idArchivo: string;
  ruta: string;
  extension: string;
}

export const archivosRepository = {
  async crear(
    datos: {
      nombre: string;
      ruta: string;
      mimeType: string;
      tamanoBytes: number;
      idPropietario: string;
    },
  ): Promise<string> {
    const { rows } = await query<{ id_archivo: string }>(
      `INSERT INTO archivos (nombre, ruta, mime_type, tamano_bytes, id_propietario)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_archivo`,
      [datos.nombre, datos.ruta, datos.mimeType, datos.tamanoBytes, datos.idPropietario],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de archivo no devolvio fila');
    return f.id_archivo;
  },

  /**
   * Archivos subidos por este usuario, no vinculados todavia.
   *
   * Las dos condiciones van en la MISMA consulta a proposito: son las dos
   * defensas del paso de vinculacion. Sin la de propietario, alguien adjunta
   * el archivo de otro citando su UUID; sin la de no-vinculado, se puede
   * re-vincular un adjunto de un ticket ajeno a uno propio.
   */
  async pendientesDe(
    cliente: PoolClient,
    idPropietario: string,
    idArchivos: string[],
  ): Promise<ArchivoPendiente[]> {
    if (idArchivos.length === 0) return [];

    const { rows } = await cliente.query<{ id_archivo: string; ruta: string }>(
      `SELECT a.id_archivo, a.ruta
         FROM archivos a
        WHERE a.id_archivo = ANY($1::uuid[])
          AND a.id_propietario = $2
          AND NOT EXISTS (
                SELECT 1 FROM archivos_detalle_tickets adt
                 WHERE adt.id_archivo = a.id_archivo
              )
          -- Mismo motivo que arriba, del otro lado: un archivo que ya es el
          -- PDF de un comprobante no se re-vincula a un ticket.
          AND NOT EXISTS (
                SELECT 1 FROM comprobantes c
                 WHERE c.id_archivo = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM activos_archivos aa
                 WHERE aa.id_archivo = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM activos ac
                 WHERE ac.id_archivo_foto = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM configuracion_qr_partners cqr
                 WHERE cqr.id_archivo_logo = a.id_archivo
              )
        FOR UPDATE`,
      [idArchivos, idPropietario],
    );

    return rows.map((f) => ({
      idArchivo: f.id_archivo,
      ruta: f.ruta,
      extension: f.ruta.includes('.') ? f.ruta.slice(f.ruta.lastIndexOf('.') + 1) : '',
    }));
  },

  async actualizarRuta(
    cliente: PoolClient,
    idArchivo: string,
    ruta: string,
  ): Promise<void> {
    await cliente.query(`UPDATE archivos SET ruta = $2 WHERE id_archivo = $1`, [
      idArchivo,
      ruta,
    ]);
  },

  /**
   * Vincula el archivo al ticket o a una entrada del hilo.
   *
   * El CHECK `num_nonnulls(id_detalle_ticket, id_ticket) = 1` del esquema
   * garantiza que sea exactamente uno de los dos, asi que no hay que
   * comprobarlo aqui: la base lo rechaza.
   */
  async vincular(
    cliente: PoolClient,
    datos: { idArchivo: string; idTicket?: string | undefined; idDetalle?: string | undefined },
  ): Promise<void> {
    await cliente.query(
      `INSERT INTO archivos_detalle_tickets (id_archivo, id_ticket, id_detalle_ticket)
       VALUES ($1, $2, $3)`,
      [datos.idArchivo, datos.idTicket ?? null, datos.idDetalle ?? null],
    );
  },

  /** Adjuntos de un ticket: los del ticket y los de todas sus entradas. */
  async deTicket(idTicket: string, esAgente: boolean): Promise<AdjuntoListado[]> {
    const { rows } = await query<{
      id_archivo: string;
      nombre: string;
      mime_type: string | null;
      tamano_bytes: string | null;
      id_detalle_ticket: string | null;
    }>(
      `SELECT a.id_archivo, a.nombre, a.mime_type, a.tamano_bytes, adt.id_detalle_ticket
         FROM archivos_detalle_tickets adt
         JOIN archivos a ON a.id_archivo = adt.id_archivo
         LEFT JOIN detalle_tickets d ON d.id_detalle_ticket = adt.id_detalle_ticket
        WHERE (adt.id_ticket = $1 OR d.id_ticket = $1)
          -- Un adjunto de una nota interna hereda su visibilidad: si la nota
          -- no se le muestra al cliente, su archivo tampoco.
          AND ($2::boolean OR adt.id_detalle_ticket IS NULL OR d.visibilidad)
        ORDER BY a.fecha_creacion`,
      [idTicket, esAgente],
    );

    return rows.map((f) => ({
      idArchivo: f.id_archivo,
      nombre: f.nombre,
      mimeType: f.mime_type ?? 'application/octet-stream',
      tamanoBytes: f.tamano_bytes === null ? 0 : Number(f.tamano_bytes),
      idDetalle: f.id_detalle_ticket,
    }));
  },

  /**
   * Archivo para descargar, con el alcance aplicado.
   *
   * Devuelve null si el archivo no existe, si no esta vinculado a nada del
   * alcance del usuario, o si cuelga de una nota interna y el usuario no es
   * agente. El servicio responde 404 en los tres casos: un 403 confirmaria
   * que el archivo existe.
   *
   * Tiene que resolver las DOS fuentes de vinculo, no solo los tickets: en
   * cuanto el explorador lista el PDF de un comprobante, un archivo que solo
   * cuelga de un comprobante seria visible e indescargable. El alcance de esa
   * rama es `comprobantes.id_partner`, igual de estricto.
   *
   * Un archivo SIN vincular sigue sin ser descargable, a proposito: esta en
   * el area de pendientes y lo unico que puede hacer con el quien lo subio es
   * adjuntarlo a algo.
   */
  async paraDescarga(
    idArchivo: string,
    partnersHabilitados: string[],
    esAgente: boolean,
    usuariosClienteHabilitados?: string[] | null,
  ): Promise<ArchivoParaDescarga | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;
    const alcanceUsuario =
      usuariosClienteHabilitados !== undefined && usuariosClienteHabilitados !== null
        ? usuariosClienteHabilitados
        : null;

    const { rows } = await query<{
      id_archivo: string;
      nombre: string;
      ruta: string;
      mime_type: string | null;
      tamano_bytes: string | null;
    }>(
      `SELECT a.id_archivo, a.nombre, a.ruta, a.mime_type, a.tamano_bytes
         FROM archivos a
        WHERE a.id_archivo = $1
          AND (
            EXISTS (
              SELECT 1
                FROM archivos_detalle_tickets adt
                LEFT JOIN detalle_tickets d ON d.id_detalle_ticket = adt.id_detalle_ticket
                JOIN tickets t ON t.id_ticket = coalesce(adt.id_ticket, d.id_ticket)
               WHERE adt.id_archivo = a.id_archivo
                 AND ($2::uuid[] IS NULL OR t.id_cliente = ANY($2::uuid[]))
                 AND ($4::uuid[] IS NULL OR t.id_usuario_cliente = ANY($4::uuid[]))
                 AND ($3::boolean OR adt.id_detalle_ticket IS NULL OR d.visibilidad)
            )
            OR EXISTS (
              SELECT 1
                FROM comprobantes c
               WHERE c.id_archivo = a.id_archivo
                 AND ($2::uuid[] IS NULL OR c.id_partner = ANY($2::uuid[]))
            )
            OR EXISTS (
              SELECT 1
                FROM activos ac
               WHERE ac.id_archivo_foto = a.id_archivo
                 AND ($2::uuid[] IS NULL OR ac.id_partner = ANY($2::uuid[]))
            )
            OR EXISTS (
              SELECT 1
                FROM activos_archivos aa
                LEFT JOIN activos ac ON ac.id_activo = aa.id_activo
                LEFT JOIN activos_imputaciones imp ON imp.id_imputacion = aa.id_imputacion
                LEFT JOIN activos ac_imp ON ac_imp.id_activo = imp.id_activo
                LEFT JOIN activos_mantenimientos mnt ON mnt.id_mantenimiento = aa.id_mantenimiento
                LEFT JOIN activos ac_mnt ON ac_mnt.id_activo = mnt.id_activo
               WHERE aa.id_archivo = a.id_archivo
                 AND (
                   $2::uuid[] IS NULL
                   OR coalesce(ac.id_partner, ac_imp.id_partner, ac_mnt.id_partner) = ANY($2::uuid[])
                 )
            )
            OR EXISTS (
              SELECT 1
                FROM configuracion_qr_partners cqr
               WHERE cqr.id_archivo_logo = a.id_archivo
                 AND ($2::uuid[] IS NULL OR cqr.id_partner IS NULL OR cqr.id_partner = ANY($2::uuid[]))
            )
          )
        LIMIT 1`,
      [idArchivo, alcance, esAgente, alcanceUsuario],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      idArchivo: f.id_archivo,
      nombre: f.nombre,
      ruta: f.ruta,
      mimeType: f.mime_type ?? 'application/octet-stream',
      tamanoBytes: f.tamano_bytes === null ? 0 : Number(f.tamano_bytes),
    };
  },

  /**
   * Archivos sin vincular mas viejos que el TTL.
   * Son los huerfanos de la subida en dos pasos: alguien eligio un archivo y
   * nunca envio el formulario.
   *
   * Tiene que mirar las DOS fuentes de vinculo. `comprobantes.id_archivo` es
   * ON DELETE SET NULL, asi que un archivo vinculado solo a un comprobante se
   * borraria sin error y dejaria el comprobante sin su PDF en silencio. El
   * modulo de comprobantes todavia no esta implementado, pero la limpieza
   * corre sola y no hay que dejarla armada para romperlo.
   */
  async pendientesVencidos(horas: number): Promise<{ idArchivo: string; ruta: string }[]> {
    const { rows } = await query<{ id_archivo: string; ruta: string }>(
      `SELECT a.id_archivo, a.ruta
         FROM archivos a
        WHERE a.fecha_creacion < now() - ($1 || ' hours')::interval
          AND NOT EXISTS (
                SELECT 1 FROM archivos_detalle_tickets adt
                 WHERE adt.id_archivo = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM comprobantes c
                 WHERE c.id_archivo = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM activos_archivos aa
                 WHERE aa.id_archivo = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM activos ac
                 WHERE ac.id_archivo_foto = a.id_archivo
              )
          AND NOT EXISTS (
                SELECT 1 FROM configuracion_qr_partners cqr
                 WHERE cqr.id_archivo_logo = a.id_archivo
              )`,
      [String(horas)],
    );
    return rows.map((f) => ({ idArchivo: f.id_archivo, ruta: f.ruta }));
  },

  async eliminar(idArchivo: string): Promise<void> {
    await query(`DELETE FROM archivos WHERE id_archivo = $1`, [idArchivo]);
  },
};

/* =====================================================================
   EXPLORADOR DE ARCHIVOS
   =====================================================================

   El arbol que definio el usuario es:

     <cliente>/
       comprobantes/<tipo de comprobante>/   (solo los tipos que existen)
       tickets/<id de ticket>/

   Los archivos SIN VINCULAR no se listan -- decision del usuario. Los sigue
   levantando la limpieza por TTL.

   Las dos fuentes de vinculo son `archivos_detalle_tickets` (adjuntos del
   hilo) y `comprobantes.id_archivo` (el PDF del comprobante). Se unen en una
   CTE para que el alcance, la visibilidad de notas internas y los filtros se
   escriban UNA sola vez y valgan para las dos.

   ALCANCE: igual que en tickets y en la descarga, va DENTRO del SQL. Hoy el
   explorador esta detras del permiso `explorador`, que `usuario_cliente` no
   tiene; el filtro esta igual porque ese permiso es administrable desde
   /roles y manana alguien se lo puede conceder a un rol externo. Si el
   alcance viviera en la pantalla, ese dia se filtrarian los archivos de
   todos los clientes (A.8.3).  */

/** De que cuelga un archivo en el explorador. */
export type OrigenArchivo = 'ticket' | 'comprobante';

export interface ArchivoExplorador {
  idArchivo: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
  fechaCreacion: string;
  propietario: { idUsuario: string; nombre: string } | null;
  cliente: { idCliente: string; nombre: string; codigo: string };
  origen: OrigenArchivo;
  ticket: { idTicket: string; numero: string; titulo: string } | null;
  comprobante: {
    idComprobante: string;
    tipo: string;
    /** Texto del tipo, de `tipos_comprobantes.descripcion`. */
    tipoDescripcion: string;
    etiqueta: string;
  } | null;
}

export interface FiltroExplorador {
  partnersHabilitados: string[];
  esAgente: boolean;
  busqueda?: string | undefined;
  /** Mimes de la familia pedida; con `mimesNegado` se usa como complemento. */
  mimes?: readonly string[] | undefined;
  mimesNegado: boolean;
  idCliente?: string | undefined;
  idTicket?: string | undefined;
  origen?: OrigenArchivo | undefined;
  tipoComprobante?: string | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  limite: number;
  desplazamiento: number;
}

export interface CarpetaTicket {
  idTicket: string;
  numero: string;
  titulo: string;
  cantidadArchivos: number;
}

export interface CarpetaComprobantes {
  tipo: string;
  /** Texto del tipo, de `tipos_comprobantes.descripcion`. */
  tipoDescripcion: string;
  cantidadArchivos: number;
}

export interface CarpetaCliente {
  idCliente: string;
  nombre: string;
  codigo: string;
  cantidadArchivos: number;
  comprobantes: CarpetaComprobantes[];
  tickets: CarpetaTicket[];
}

/**
 * Un vinculo por archivo, de cualquiera de las dos fuentes.
 *
 * `row_number()` desempata el caso en que un mismo archivo este vinculado a
 * un ticket Y a un comprobante: el esquema lo permite (son dos FK
 * independientes) aunque hoy nada en la aplicacion lo produzca. Sin el
 * desempate el archivo saldria dos veces y `count(*) OVER ()` mentiria.
 * El orden por `origen` hace ganar al comprobante, que es el vinculo mas
 * especifico; lo que importa es que sea determinista.
 *
 * El `$2` (es agente) filtra los adjuntos de notas internas en la rama de
 * tickets: un adjunto hereda la visibilidad de la entrada de la que cuelga,
 * o el mismo archivo que no aparece en el hilo aparece en el explorador.
 */
const CTE_VINCULOS = `
  WITH vinculos AS (
    SELECT a.id_archivo,
           'ticket'::text   AS origen,
           t.id_cliente     AS id_cliente,
           t.id_ticket      AS id_ticket,
           t.numero::text   AS ticket_numero,
           t.titulo         AS ticket_titulo,
           NULL::uuid       AS id_comprobante,
           NULL::text       AS comprobante_tipo,
           NULL::text       AS comprobante_tipo_descripcion,
           NULL::text       AS comprobante_etiqueta
      FROM archivos_detalle_tickets adt
      JOIN archivos a             ON a.id_archivo = adt.id_archivo
      LEFT JOIN detalle_tickets d ON d.id_detalle_ticket = adt.id_detalle_ticket
      JOIN tickets t              ON t.id_ticket = coalesce(adt.id_ticket, d.id_ticket)
     WHERE ($2::boolean OR adt.id_detalle_ticket IS NULL OR d.visibilidad)
    UNION ALL
    SELECT a.id_archivo,
           'comprobante'::text,
           c.id_partner,
           NULL::uuid,
           NULL::text,
           NULL::text,
           c.id_comprobante,
           c.tipo::text,
           /* El texto del tipo sale de la configuracion, no de un mapa en el
              cliente. Importa especialmente aca: estas rutas las gobierna el
              permiso explorador, asi que quien las usa puede NO tener
              lectura sobre comprobantes y no poder pedir la configuracion por
              su cuenta. LEFT JOIN y coalesce al codigo por la fila ausente. */
           coalesce(tc.descripcion, c.tipo::text),
           ${sqlEtiquetaComprobante('c')}
      FROM comprobantes c
      JOIN archivos a ON a.id_archivo = c.id_archivo
      LEFT JOIN tipos_comprobantes tc ON tc.tipo = c.tipo
  ),
  unicos AS (
    SELECT * FROM (
      SELECT v.*,
             row_number() OVER (PARTITION BY v.id_archivo ORDER BY v.origen) AS rn
        FROM vinculos v
    ) q WHERE q.rn = 1
  )`;

/**
 * Condiciones comunes al listado y al arbol.
 *
 * `hasta` se compara contra el dia siguiente para que sea inclusivo: el
 * panel manda una fecha suelta y la persona que escribe "hasta el 7" espera
 * que entre lo del 7.
 *
 * El filtro de familia es `(mime = ANY($4)) <> $5`: con `$5` en false pide
 * los de la familia, con `$5` en true pide el complemento (familia `otro`).
 */
const FILTROS_EXPLORADOR = `
       ($1::uuid[] IS NULL OR u.id_cliente = ANY($1::uuid[]))
   AND ($3::text IS NULL OR a.nombre ILIKE $3 ESCAPE '\\')
   AND ($4::text[] IS NULL OR ((a.mime_type = ANY($4::text[])) <> $5::boolean))
   AND ($6::uuid IS NULL OR u.id_cliente = $6::uuid)
   AND ($7::uuid IS NULL OR u.id_ticket = $7::uuid)
   AND ($8::text IS NULL OR u.origen = $8::text)
   AND ($9::text IS NULL OR u.comprobante_tipo = $9::text)
   AND ($10::date IS NULL OR a.fecha_creacion >= $10::date)
   AND ($11::date IS NULL OR a.fecha_creacion < ($11::date + 1))`;

function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

interface FilaExplorador {
  total: string;
  id_archivo: string;
  nombre: string;
  mime_type: string | null;
  tamano_bytes: string | null;
  fecha_creacion: Date;
  id_propietario: string | null;
  propietario_nombre: string | null;
  id_cliente: string;
  cliente_nombre: string;
  cliente_codigo: string;
  origen: OrigenArchivo;
  id_ticket: string | null;
  ticket_numero: string | null;
  ticket_titulo: string | null;
  id_comprobante: string | null;
  comprobante_tipo: string | null;
  comprobante_tipo_descripcion: string | null;
  comprobante_etiqueta: string | null;
}

/**
 * Parametros comunes del explorador, en el orden que esperan `CTE_VINCULOS` y
 * `FILTROS_EXPLORADOR`. El listado agrega limite y desplazamiento al final.
 */
function parametros(filtro: FiltroExplorador): unknown[] {
  return [
    filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null,
    filtro.esAgente,
    filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null,
    filtro.mimes ?? null,
    filtro.mimesNegado,
    filtro.idCliente ?? null,
    filtro.idTicket ?? null,
    filtro.origen ?? null,
    filtro.tipoComprobante ?? null,
    filtro.desde ?? null,
    filtro.hasta ?? null,
  ];
}

export const exploradorRepository = {
  /** Listado plano, paginado y alcanzado. Nunca devuelve `ruta`. */
  async listar(
    filtro: FiltroExplorador,
  ): Promise<{ total: number; items: ArchivoExplorador[] }> {
    const { rows } = await query<FilaExplorador>(
      `${CTE_VINCULOS}
       SELECT count(*) OVER () AS total,
              a.id_archivo,
              a.nombre,
              a.mime_type,
              a.tamano_bytes,
              a.fecha_creacion,
              a.id_propietario,
              prop.nombre        AS propietario_nombre,
              u.id_cliente,
              p.razon_social     AS cliente_nombre,
              p.codigo           AS cliente_codigo,
              u.origen,
              u.id_ticket,
              u.ticket_numero,
              u.ticket_titulo,
              u.id_comprobante,
              u.comprobante_tipo,
              u.comprobante_tipo_descripcion,
              u.comprobante_etiqueta
         FROM unicos u
         JOIN archivos a         ON a.id_archivo = u.id_archivo
         JOIN partners p         ON p.id_partner = u.id_cliente
         LEFT JOIN usuarios prop ON prop.id_usuario = a.id_propietario
        WHERE ${FILTROS_EXPLORADOR}
        ORDER BY a.fecha_creacion DESC, a.id_archivo
        LIMIT $12 OFFSET $13`,
      [...parametros(filtro), filtro.limite, filtro.desplazamiento],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idArchivo: f.id_archivo,
        nombre: f.nombre,
        mimeType: f.mime_type ?? 'application/octet-stream',
        tamanoBytes: f.tamano_bytes === null ? 0 : Number(f.tamano_bytes),
        fechaCreacion: f.fecha_creacion.toISOString(),
        /* El propietario es ON DELETE SET NULL: un archivo sobrevive al
           usuario que lo subio. */
        propietario:
          f.id_propietario && f.propietario_nombre
            ? { idUsuario: f.id_propietario, nombre: f.propietario_nombre }
            : null,
        cliente: {
          idCliente: f.id_cliente,
          nombre: f.cliente_nombre,
          codigo: f.cliente_codigo,
        },
        origen: f.origen,
        ticket:
          f.id_ticket && f.ticket_numero && f.ticket_titulo
            ? { idTicket: f.id_ticket, numero: f.ticket_numero, titulo: f.ticket_titulo }
            : null,
        comprobante:
          f.id_comprobante && f.comprobante_tipo && f.comprobante_etiqueta
            ? {
                idComprobante: f.id_comprobante,
                tipo: f.comprobante_tipo,
                tipoDescripcion: f.comprobante_tipo_descripcion ?? f.comprobante_tipo,
                etiqueta: f.comprobante_etiqueta,
              }
            : null,
      })),
    };
  },

  /**
   * El arbol de carpetas, con el conteo de cada una.
   *
   * Una sola consulta y no tres: el panel necesita las tres capas juntas para
   * dibujar el arbol, y tres idas a la base por pantalla no se justifican. Se
   * agrega en SQL con `jsonb_agg` porque armar el anidado en JavaScript
   * obligaria a traer una fila por archivo.
   *
   * Solo aparecen las carpetas QUE EXISTEN: un cliente sin archivos no sale, y
   * un cliente con solo adjuntos de tickets no trae la carpeta `comprobantes`.
   * Es lo que pidio el usuario, y evita dibujar un arbol de carpetas vacias.
   */
  async arbol(filtro: FiltroExplorador): Promise<CarpetaCliente[]> {
    const { rows } = await query<{
      id_cliente: string;
      nombre: string;
      codigo: string;
      cantidad: string;
      comprobantes: CarpetaComprobantes[] | null;
      tickets: CarpetaTicket[] | null;
    }>(
      `${CTE_VINCULOS},
       hojas AS (
         SELECT u.id_cliente,
                p.razon_social,
                p.codigo,
                u.origen,
                u.id_ticket,
                u.ticket_numero,
                u.ticket_titulo,
                u.comprobante_tipo,
                u.comprobante_tipo_descripcion,
                count(*) AS cantidad
           FROM unicos u
           JOIN archivos a ON a.id_archivo = u.id_archivo
           JOIN partners p ON p.id_partner = u.id_cliente
          WHERE ${FILTROS_EXPLORADOR}
          GROUP BY u.id_cliente, p.razon_social, p.codigo, u.origen,
                   u.id_ticket, u.ticket_numero, u.ticket_titulo,
                   u.comprobante_tipo, u.comprobante_tipo_descripcion
       )
       SELECT h.id_cliente,
              h.razon_social AS nombre,
              h.codigo,
              sum(h.cantidad)::text AS cantidad,
              jsonb_agg(
                jsonb_build_object('tipo', h.comprobante_tipo,
                                   'tipoDescripcion', h.comprobante_tipo_descripcion,
                                   'cantidadArchivos', h.cantidad)
                ORDER BY h.comprobante_tipo
              ) FILTER (WHERE h.origen = 'comprobante') AS comprobantes,
              jsonb_agg(
                jsonb_build_object('idTicket', h.id_ticket,
                                   'numero', h.ticket_numero,
                                   'titulo', h.ticket_titulo,
                                   'cantidadArchivos', h.cantidad)
                ORDER BY h.ticket_numero::bigint DESC
              ) FILTER (WHERE h.origen = 'ticket') AS tickets
         FROM hojas h
        GROUP BY h.id_cliente, h.razon_social, h.codigo
        ORDER BY h.razon_social`,
      parametros(filtro),
    );

    return rows.map((f) => ({
      idCliente: f.id_cliente,
      nombre: f.nombre,
      codigo: f.codigo,
      cantidadArchivos: Number(f.cantidad),
      /* FILTER sin filas devuelve NULL, no un array vacio. */
      comprobantes: f.comprobantes ?? [],
      tickets: f.tickets ?? [],
    }));
  },
};
