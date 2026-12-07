/**
 * Capa de datos de archivos adjuntos.
 *
 * El filtro de alcance de la descarga va DENTRO del SQL, igual que en tickets:
 * un usuario de cliente no puede bajar el adjunto de un ticket ajeno ni
 * conociendo el UUID del archivo (ISO 27001 A.8.3).
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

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
   * Devuelve null si el archivo no existe, si no esta vinculado a ningun
   * ticket del alcance del usuario, o si cuelga de una nota interna y el
   * usuario no es agente. El servicio responde 404 en los tres casos: un 403
   * confirmaria que el archivo existe.
   */
  async paraDescarga(
    idArchivo: string,
    partnersHabilitados: string[],
    esAgente: boolean,
  ): Promise<ArchivoParaDescarga | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rows } = await query<{
      id_archivo: string;
      nombre: string;
      ruta: string;
      mime_type: string | null;
      tamano_bytes: string | null;
    }>(
      `SELECT a.id_archivo, a.nombre, a.ruta, a.mime_type, a.tamano_bytes
         FROM archivos a
         JOIN archivos_detalle_tickets adt ON adt.id_archivo = a.id_archivo
         LEFT JOIN detalle_tickets d ON d.id_detalle_ticket = adt.id_detalle_ticket
         JOIN tickets t ON t.id_ticket = coalesce(adt.id_ticket, d.id_ticket)
        WHERE a.id_archivo = $1
          AND ($2::uuid[] IS NULL OR t.id_cliente = ANY($2::uuid[]))
          AND ($3::boolean OR adt.id_detalle_ticket IS NULL OR d.visibilidad)
        LIMIT 1`,
      [idArchivo, alcance, esAgente],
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
   */
  async pendientesVencidos(horas: number): Promise<{ idArchivo: string; ruta: string }[]> {
    const { rows } = await query<{ id_archivo: string; ruta: string }>(
      `SELECT a.id_archivo, a.ruta
         FROM archivos a
        WHERE a.fecha_creacion < now() - ($1 || ' hours')::interval
          AND NOT EXISTS (
                SELECT 1 FROM archivos_detalle_tickets adt
                 WHERE adt.id_archivo = a.id_archivo
              )`,
      [String(horas)],
    );
    return rows.map((f) => ({ idArchivo: f.id_archivo, ruta: f.ruta }));
  },

  async eliminar(idArchivo: string): Promise<void> {
    await query(`DELETE FROM archivos WHERE id_archivo = $1`, [idArchivo]);
  },
};
