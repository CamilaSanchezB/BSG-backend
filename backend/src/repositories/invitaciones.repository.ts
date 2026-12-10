/**
 * Capa de datos de invitaciones.
 *
 * Nunca entra ni sale un token en claro de este archivo: solo su SHA-256.
 * El token en claro existe un instante en el servicio, viaja una sola vez en
 * la respuesta del alta, y no se guarda en ningun lado.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

export interface InvitacionVigente {
  idInvitacion: string;
  idUsuario: string;
  fechaExpiracion: string;
}

export interface EstadoInvitacion {
  /** Hay una invitacion sin usar y sin vencer. */
  pendiente: boolean;
  fechaExpiracion: string | null;
  /** Cuando se canjeo la ultima, si se canjeo alguna. */
  fechaUso: string | null;
}

export const invitacionesRepository = {
  /**
   * Crea la invitacion, invalidando cualquiera anterior sin usar.
   *
   * El borrado previo no es opcional: el indice parcial
   * `invitaciones_vigente_uq` impide dos invitaciones sin usar para el mismo
   * usuario. Es a proposito, para no dejar varios enlaces vivos a la vez.
   */
  async crear(
    cliente: PoolClient,
    datos: {
      idUsuario: string;
      tokenHash: string;
      horasValidez: number;
      idEmisor: string | null;
    },
  ): Promise<{ idInvitacion: string; fechaExpiracion: string }> {
    await cliente.query(
      `DELETE FROM invitaciones_usuario WHERE id_usuario = $1 AND fecha_uso IS NULL`,
      [datos.idUsuario],
    );

    const { rows } = await cliente.query<{
      id_invitacion: string;
      fecha_expiracion: Date;
    }>(
      `INSERT INTO invitaciones_usuario
              (id_usuario, token_hash, fecha_expiracion, id_emisor)
       VALUES ($1, $2, now() + ($3 || ' hours')::interval, $4)
       RETURNING id_invitacion, fecha_expiracion`,
      [datos.idUsuario, datos.tokenHash, String(datos.horasValidez), datos.idEmisor],
    );

    const f = rows[0];
    if (!f) throw new Error('INSERT de invitacion no devolvio fila');
    return {
      idInvitacion: f.id_invitacion,
      fechaExpiracion: f.fecha_expiracion.toISOString(),
    };
  },

  /**
   * Busca una invitacion vigente por el hash de su token.
   *
   * La vigencia se evalua EN LA CONSULTA (sin usar y sin vencer), asi que no
   * hay forma de que el servicio se olvide de comprobarla.
   */
  async buscarVigente(tokenHash: string): Promise<InvitacionVigente | null> {
    const { rows } = await query<{
      id_invitacion: string;
      id_usuario: string;
      fecha_expiracion: Date;
    }>(
      `SELECT id_invitacion, id_usuario, fecha_expiracion
         FROM invitaciones_usuario
        WHERE token_hash = $1
          AND fecha_uso IS NULL
          AND fecha_expiracion > now()`,
      [tokenHash],
    );

    const f = rows[0];
    if (!f) return null;
    return {
      idInvitacion: f.id_invitacion,
      idUsuario: f.id_usuario,
      fechaExpiracion: f.fecha_expiracion.toISOString(),
    };
  },

  /**
   * Marca la invitacion como usada y escribe la contrasena, en una sola
   * transaccion.
   *
   * El `AND fecha_uso IS NULL` del UPDATE es la defensa real contra el uso
   * doble: si dos peticiones llegan con el mismo token a la vez, solo una
   * actualiza una fila. Comprobar antes y escribir despues dejaria una
   * ventana entre las dos cosas.
   *
   * Devuelve false si la invitacion ya habia sido usada.
   */
  async canjear(
    cliente: PoolClient,
    datos: {
      idInvitacion: string;
      idUsuario: string;
      contrasenaHash: string;
      contrasenaCifrada: string;
    },
  ): Promise<boolean> {
    const { rowCount } = await cliente.query(
      `UPDATE invitaciones_usuario
          SET fecha_uso = now()
        WHERE id_invitacion = $1
          AND fecha_uso IS NULL`,
      [datos.idInvitacion],
    );

    if ((rowCount ?? 0) === 0) return false;

    await cliente.query(
      `UPDATE usuarios
          SET contrasena_hash = $2,
              contrasena_cifrada = $3
        WHERE id_usuario = $1`,
      [datos.idUsuario, datos.contrasenaHash, datos.contrasenaCifrada],
    );

    return true;
  },

  /** Invalida invitaciones o enlaces de restablecimiento pendientes. */
  async invalidarPendientes(cliente: PoolClient, idUsuario: string): Promise<void> {
    await cliente.query(
      `DELETE FROM invitaciones_usuario WHERE id_usuario = $1 AND fecha_uso IS NULL`,
      [idUsuario],
    );
  },

  /** Estado de la invitacion de un usuario, para mostrarlo en su detalle. */
  async estadoDe(idUsuario: string): Promise<EstadoInvitacion> {
    const { rows } = await query<{
      pendiente: boolean;
      fecha_expiracion: Date | null;
      fecha_uso: Date | null;
    }>(
      `SELECT (fecha_uso IS NULL AND fecha_expiracion > now()) AS pendiente,
              fecha_expiracion,
              fecha_uso
         FROM invitaciones_usuario
        WHERE id_usuario = $1
        ORDER BY fecha_creacion DESC
        LIMIT 1`,
      [idUsuario],
    );

    const f = rows[0];
    if (!f) return { pendiente: false, fechaExpiracion: null, fechaUso: null };

    return {
      pendiente: f.pendiente,
      fechaExpiracion: f.fecha_expiracion?.toISOString() ?? null,
      fechaUso: f.fecha_uso?.toISOString() ?? null,
    };
  },
};
