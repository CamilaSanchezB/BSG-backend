/**
 * Capa de datos de usuarios.
 *
 * Esta capa es la unica que escribe SQL. El servicio no sabe si los datos
 * vienen de PostgreSQL, y el controlador no sabe que existe SQL.
 *
 * Todas las consultas son parametrizadas ($1, $2...): defensa contra
 * inyeccion SQL (ISO 27001 A.8.28).
 */
import { query } from '../config/db.js';
import type { Modulo, PermisoEfectivo, VinculoCliente } from '../types/auth.js';

export interface UsuarioConCredencial {
  idUsuario: string;
  email: string;
  nombre: string;
  contrasenaHash: string;
  activo: boolean;
}

export interface ContextoUsuario {
  idUsuario: string;
  email: string;
  nombre: string;
  roles: string[];
  permisos: PermisoEfectivo[];
  idAgente: string | null;
  vinculosCliente: VinculoCliente[];
  partnersHabilitados: string[];
}

export const usuariosRepository = {
  /**
   * Busca por email para el login.
   * La comparacion es case-insensitive, igual que el indice unico
   * `usuarios_email_uq` sobre lower(email).
   */
  async buscarPorEmail(email: string): Promise<UsuarioConCredencial | null> {
    const { rows } = await query<{
      id_usuario: string;
      email: string;
      nombre: string;
      contrasena_hash: string;
      activo: boolean;
    }>(
      `SELECT id_usuario, email, nombre, contrasena_hash, activo
         FROM usuarios
        WHERE lower(email) = lower($1)`,
      [email],
    );

    const fila = rows[0];
    if (!fila) return null;

    return {
      idUsuario: fila.id_usuario,
      email: fila.email,
      nombre: fila.nombre,
      contrasenaHash: fila.contrasena_hash,
      activo: fila.activo,
    };
  },

  /**
   * Arma el contexto de autorizacion completo en una sola ida a la base.
   *
   * Los permisos se agregan con bool_or: si el usuario tiene dos roles y uno
   * concede escritura sobre `tickets`, el permiso efectivo es escritura.
   *
   * Se llama en cada peticion autenticada. Si el volumen lo justifica, el
   * lugar para cachear es aqui, con TTL corto (30-60 s) e invalidacion al
   * cambiar roles: un cache largo retrasaria la revocacion de accesos y eso
   * es exactamente lo que A.5.18 pide evitar.
   */
  async cargarContexto(idUsuario: string): Promise<ContextoUsuario | null> {
    const { rows } = await query<{
      id_usuario: string;
      email: string;
      nombre: string;
      roles: string[] | null;
      permisos: { modulo: Modulo; lectura: boolean; escritura: boolean }[] | null;
      id_agente: string | null;
      vinculos: VinculoCliente[] | null;
    }>(
      `WITH base AS (
         SELECT id_usuario, email, nombre
           FROM usuarios
          WHERE id_usuario = $1 AND activo
       ),
       rol AS (
         SELECT array_agg(r.nombre ORDER BY r.nombre) AS roles
           FROM usuarios_roles ur
           JOIN roles r ON r.id_rol = ur.id_rol
          WHERE ur.id_usuario = $1
       ),
       perm AS (
         SELECT jsonb_agg(
                  jsonb_build_object(
                    'modulo',    x.modulo,
                    'lectura',   x.lectura,
                    'escritura', x.escritura
                  ) ORDER BY x.modulo
                ) AS permisos
           FROM (
             SELECT m.codigo             AS modulo,
                    bool_or(rp.lectura)   AS lectura,
                    bool_or(rp.escritura) AS escritura
               FROM usuarios_roles ur
               JOIN roles_permisos rp ON rp.id_rol = ur.id_rol
               JOIN permisos p        ON p.id_permiso = rp.id_permiso
               JOIN modulos m         ON m.id_modulo = p.id_modulo
              WHERE ur.id_usuario = $1 AND m.activo
              GROUP BY m.codigo
           ) x
       ),
       ag AS (
         SELECT id_agente FROM agentes WHERE id_usuario = $1 AND activo
       ),
       part AS (
         SELECT jsonb_agg(
                  jsonb_build_object(
                    'idUsuarioCliente', id_usuario_cliente,
                    'idCliente',        id_cliente
                  ) ORDER BY id_cliente
                ) AS vinculos
           FROM usuarios_clientes
          WHERE id_usuario = $1 AND activo
       )
       SELECT b.id_usuario,
              b.email,
              b.nombre,
              r.roles,
              pe.permisos,
              a.id_agente,
              pa.vinculos
         FROM base b
         CROSS JOIN rol r
         CROSS JOIN perm pe
         CROSS JOIN part pa
         LEFT JOIN ag a ON true`,
      [idUsuario],
    );

    const fila = rows[0];
    if (!fila) return null;

    const vinculos = fila.vinculos ?? [];

    return {
      idUsuario: fila.id_usuario,
      email: fila.email,
      nombre: fila.nombre,
      roles: fila.roles ?? [],
      permisos: fila.permisos ?? [],
      idAgente: fila.id_agente,
      vinculosCliente: vinculos,
      partnersHabilitados: vinculos.map((v) => v.idCliente),
    };
  },
};
