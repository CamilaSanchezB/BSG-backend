/**
 * Capa de datos del ABM de roles.
 *
 * La matriz de permisos se arma SIEMPRE completa, desde la tabla `modulos`
 * con un LEFT JOIN a `roles_permisos`: los modulos sin fila salen en `false`.
 *
 * Esto no es un adorno. El PATCH reemplaza el conjunto, y el panel dibuja la
 * matriz con lo que le llega: si la respuesta trajera solo los modulos
 * concedidos, el dia que se agregue un modulo el panel no lo dibujaria y cada
 * guardado lo apagaria en silencio. Mandando el catalogo completo, la pantalla
 * nunca miente sobre que existe.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';

export interface PermisoEfectivo {
  modulo: string;
  lectura: boolean;
  escritura: boolean;
}

export interface RolDetalle {
  idRol: string;
  nombre: string;
  descripcion: string;
  esDelSistema: boolean;
  cantidadUsuarios: number;
  permisos: PermisoEfectivo[];
  fechaActualizacion: string;
}

/* La matriz completa como jsonb, reutilizada por el listado y el detalle. */
const MATRIZ = `
              (SELECT jsonb_agg(
                        jsonb_build_object(
                          'modulo',    m.codigo,
                          'lectura',   coalesce(rp.lectura, false),
                          'escritura', coalesce(rp.escritura, false)
                        ) ORDER BY m.orden, m.codigo)
                 FROM modulos m
                 LEFT JOIN permisos p       ON p.id_modulo = m.id_modulo
                 LEFT JOIN roles_permisos rp ON rp.id_permiso = p.id_permiso
                                            AND rp.id_rol = r.id_rol
                WHERE m.activo) AS permisos`;

const CANTIDAD = `
              (SELECT count(*) FROM usuarios_roles ur WHERE ur.id_rol = r.id_rol) AS cantidad_usuarios`;

interface FilaRol {
  id_rol: string;
  nombre: string;
  descripcion: string;
  es_del_sistema: boolean;
  cantidad_usuarios: string;
  permisos: PermisoEfectivo[] | null;
  fecha_actualizacion: Date;
}

function mapear(f: FilaRol): RolDetalle {
  return {
    idRol: f.id_rol,
    nombre: f.nombre,
    descripcion: f.descripcion,
    esDelSistema: f.es_del_sistema,
    cantidadUsuarios: Number(f.cantidad_usuarios),
    permisos: f.permisos ?? [],
    /* Truncado al milisegundo por el mismo motivo que en tickets: un Date de
       JavaScript no llega al microsegundo y el testigo nunca coincidiria. */
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const rolesRepository = {
  async listar(): Promise<RolDetalle[]> {
    const { rows } = await query<FilaRol>(
      `SELECT r.id_rol, r.nombre, r.descripcion, r.es_del_sistema,
              date_trunc('milliseconds', r.fecha_actualizacion) AS fecha_actualizacion,
              ${CANTIDAD},
              ${MATRIZ}
         FROM roles r
        ORDER BY r.nombre`,
    );
    return rows.map(mapear);
  },

  async obtenerPorId(idRol: string): Promise<RolDetalle | null> {
    const { rows } = await query<FilaRol>(
      `SELECT r.id_rol, r.nombre, r.descripcion, r.es_del_sistema,
              date_trunc('milliseconds', r.fecha_actualizacion) AS fecha_actualizacion,
              ${CANTIDAD},
              ${MATRIZ}
         FROM roles r
        WHERE r.id_rol = $1`,
      [idRol],
    );
    const f = rows[0];
    return f ? mapear(f) : null;
  },

  async nombreTomado(nombre: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM roles WHERE lower(nombre) = lower($1)`,
      [nombre],
    );
    return (rowCount ?? 0) > 0;
  },

  /** Codigos de modulo activos, para validar la matriz que llega. */
  async modulosValidos(): Promise<string[]> {
    const { rows } = await query<{ codigo: string }>(
      `SELECT codigo FROM modulos WHERE activo ORDER BY orden, codigo`,
    );
    return rows.map((f) => f.codigo);
  },

  async crear(
    cliente: PoolClient,
    datos: { nombre: string; descripcion: string },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_rol: string }>(
      `INSERT INTO roles (nombre, descripcion) VALUES ($1, $2) RETURNING id_rol`,
      [datos.nombre, datos.descripcion],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de rol no devolvio fila');
    return f.id_rol;
  },

  /**
   * Actualiza descripcion con testigo de concurrencia opcional.
   *
   * Devuelve false si el testigo no coincide. El UPDATE se hace siempre
   * (incluso sin descripcion nueva) para que el trigger mueva
   * `fecha_actualizacion`: asi un cambio que solo toca la matriz tambien
   * invalida el testigo de quien tuviera la pantalla abierta.
   */
  async actualizar(
    cliente: PoolClient,
    idRol: string,
    cambios: {
      descripcion?: string | undefined;
      fechaActualizacionEsperada?: string | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await cliente.query(
      `UPDATE roles
          SET descripcion = coalesce($2, descripcion)
        WHERE id_rol = $1
          AND ($3::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $3::timestamptz))`,
      [idRol, cambios.descripcion ?? null, cambios.fechaActualizacionEsperada ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  /**
   * Reemplaza la matriz completa.
   *
   * Se borra y se reinserta en lugar de hacer upserts celda por celda: la
   * semantica del PATCH es "reemplazar el conjunto", y un borrado total
   * seguido de una insercion es exactamente eso, sin estados intermedios
   * raros ni filas huerfanas de un modulo que ya no existe.
   */
  async reemplazarMatriz(
    cliente: PoolClient,
    idRol: string,
    permisos: PermisoEfectivo[],
  ): Promise<void> {
    await cliente.query(`DELETE FROM roles_permisos WHERE id_rol = $1`, [idRol]);

    /* Solo se guardan las celdas que conceden algo: una fila con los dos
       booleanos en false es equivalente a no tener fila, y guardarla llenaria
       la tabla de ruido. El LEFT JOIN del listado las devuelve en false. */
    const conceden = permisos.filter((p) => p.lectura || p.escritura);
    if (conceden.length === 0) return;

    await cliente.query(
      `INSERT INTO roles_permisos (id_rol, id_permiso, lectura, escritura)
       SELECT $1, p.id_permiso, v.lectura, v.escritura
         FROM jsonb_to_recordset($2::jsonb)
                AS v(modulo text, lectura boolean, escritura boolean)
         JOIN modulos m  ON m.codigo = v.modulo AND m.activo
         JOIN permisos p ON p.id_modulo = m.id_modulo
       ON CONFLICT (id_rol, id_permiso)
         DO UPDATE SET lectura = EXCLUDED.lectura, escritura = EXCLUDED.escritura`,
      [idRol, JSON.stringify(conceden)],
    );
  },

  /**
   * Borrado fisico.
   *
   * Devuelve false si no existia. Los guardas (rol del sistema, con usuarios
   * asignados) los aplica el servicio antes de llegar aca: tienen que
   * responder 409 con un mensaje propio, y eso no se puede expresar desde el
   * resultado de un DELETE.
   */
  async eliminar(idRol: string): Promise<boolean> {
    const { rowCount } = await query(`DELETE FROM roles WHERE id_rol = $1`, [idRol]);
    return (rowCount ?? 0) > 0;
  },

  /**
   * Permisos efectivos que tendria un usuario si la matriz de `idRol` fuera
   * la que se propone, considerando TODOS sus roles.
   *
   * Es la consulta que decide el auto-bloqueo. Se evalua sobre el usuario que
   * pide el cambio y no sobre el rol en aislamiento, porque un usuario puede
   * tener varios roles: quitarle `usuarios:escritura` al rol administrador es
   * inofensivo para quien ademas tiene otro rol que se lo concede.
   */
  async permisosEfectivosSimulando(
    idUsuario: string,
    idRol: string,
    matrizPropuesta: PermisoEfectivo[],
  ): Promise<PermisoEfectivo[]> {
    const { rows } = await query<{
      modulo: string;
      lectura: boolean;
      escritura: boolean;
    }>(
      `WITH propuesta AS (
         SELECT v.modulo, v.lectura, v.escritura
           FROM jsonb_to_recordset($3::jsonb)
                  AS v(modulo text, lectura boolean, escritura boolean)
       ),
       -- Los roles del usuario, con su matriz: la propuesta para el rol que
       -- se esta editando, la guardada para los demas.
       efectivo AS (
         SELECT m.codigo AS modulo,
                CASE WHEN ur.id_rol = $2 THEN coalesce(pr.lectura, false)
                     ELSE coalesce(rp.lectura, false) END   AS lectura,
                CASE WHEN ur.id_rol = $2 THEN coalesce(pr.escritura, false)
                     ELSE coalesce(rp.escritura, false) END AS escritura
           FROM usuarios_roles ur
           CROSS JOIN modulos m
           LEFT JOIN permisos p        ON p.id_modulo = m.id_modulo
           LEFT JOIN roles_permisos rp ON rp.id_permiso = p.id_permiso
                                      AND rp.id_rol = ur.id_rol
           LEFT JOIN propuesta pr      ON pr.modulo = m.codigo
          WHERE ur.id_usuario = $1 AND m.activo
       )
       SELECT modulo,
              bool_or(lectura)   AS lectura,
              bool_or(escritura) AS escritura
         FROM efectivo
        GROUP BY modulo`,
      [idUsuario, idRol, JSON.stringify(matrizPropuesta)],
    );

    return rows;
  },
};
