/**
 * Capa de datos de usuarios.
 *
 * Esta capa es la unica que escribe SQL. El servicio no sabe si los datos
 * vienen de PostgreSQL, y el controlador no sabe que existe SQL.
 *
 * Todas las consultas son parametrizadas ($1, $2...): defensa contra
 * inyeccion SQL (ISO 27001 A.8.28).
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';
import type { AreaResumen, Modulo, PermisoEfectivo, VinculoCliente } from '../types/auth.js';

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
  areaPredeterminada: AreaResumen | null;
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
      area_predeterminada_id: string | null;
      area_predeterminada_nombre: string | null;
    }>(
      `WITH base AS (
         SELECT u.id_usuario,
                u.email,
                u.nombre,
                ap.id_area AS area_predeterminada_id,
                ap.nombre  AS area_predeterminada_nombre
           FROM usuarios u
           LEFT JOIN areas ap ON ap.id_area = u.id_area_predeterminada AND ap.activo
          WHERE u.id_usuario = $1 AND u.activo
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
              pa.vinculos,
              b.area_predeterminada_id,
              b.area_predeterminada_nombre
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
      areaPredeterminada:
        fila.area_predeterminada_id && fila.area_predeterminada_nombre
          ? {
              idArea: fila.area_predeterminada_id,
              nombre: fila.area_predeterminada_nombre,
            }
          : null,
    };
  },
};

// ---------------------------------------------------------------------------
// Administracion de usuarios
// ---------------------------------------------------------------------------

export interface UsuarioListado {
  idUsuario: string;
  email: string;
  nombre: string;
  activo: boolean;
  esAgente: boolean;
  tieneContrasena: boolean;
  roles: string[];
  /** Partners habilitados, para usuarios de cliente. */
  clientes: { idCliente: string; nombre: string }[];
  /** Area predeterminada para usuarios de cliente al cargar tickets. */
  areaPredeterminada: AreaResumen | null;
  fechaCreacion: string;
}

export interface UsuarioDetalle extends UsuarioListado {
  /** Permisos efectivos resueltos desde los roles, como en /auth/yo. */
  permisos: PermisoEfectivo[];
  fechaActualizacion: string;
}

export interface FiltroUsuarios {
  busqueda?: string | undefined;
  activo?: boolean | undefined;
  esAgente?: boolean | undefined;
  rol?: string | undefined;
  idCliente?: string | undefined;
  limite: number;
  desplazamiento: number;
}

export interface RolCatalogo {
  idRol: string;
  nombre: string;
  descripcion: string | null;
}

/** Neutraliza los comodines de LIKE del texto que escribe el usuario. */
function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

/* Columnas comunes del listado y del detalle. */
const SELECT_USUARIO = `
              u.id_usuario,
              u.email,
              u.nombre,
              u.activo,
              (ag.id_agente IS NOT NULL) AS es_agente,
              (u.contrasena_hash <> '!sin-credencial') AS tiene_contrasena,
              ap.id_area AS area_predeterminada_id,
              ap.nombre  AS area_predeterminada_nombre,
              u.fecha_creacion,
              coalesce(
                (SELECT array_agg(r.nombre ORDER BY r.nombre)
                   FROM usuarios_roles ur
                   JOIN roles r ON r.id_rol = ur.id_rol
                  WHERE ur.id_usuario = u.id_usuario),
                ARRAY[]::text[]
              ) AS roles,
              coalesce(
                (SELECT jsonb_agg(
                          jsonb_build_object('idCliente', p.id_partner,
                                             'nombre',    p.razon_social)
                          ORDER BY p.razon_social)
                   FROM usuarios_clientes uc
                   JOIN partners p ON p.id_partner = uc.id_cliente
                  WHERE uc.id_usuario = u.id_usuario AND uc.activo),
                '[]'::jsonb
              ) AS clientes`;

interface FilaUsuario {
  id_usuario: string;
  email: string;
  nombre: string;
  activo: boolean;
  es_agente: boolean;
  tiene_contrasena: boolean;
  roles: string[];
  clientes: { idCliente: string; nombre: string }[];
  area_predeterminada_id: string | null;
  area_predeterminada_nombre: string | null;
  fecha_creacion: Date;
}

function mapearUsuario(f: FilaUsuario): UsuarioListado {
  return {
    idUsuario: f.id_usuario,
    email: f.email,
    nombre: f.nombre,
    activo: f.activo,
    esAgente: f.es_agente,
    tieneContrasena: f.tiene_contrasena,
    roles: f.roles,
    clientes: f.clientes,
    areaPredeterminada:
      f.area_predeterminada_id && f.area_predeterminada_nombre
        ? { idArea: f.area_predeterminada_id, nombre: f.area_predeterminada_nombre }
        : null,
    fechaCreacion: f.fecha_creacion.toISOString(),
  };
}

export const usuariosAdminRepository = {
  async listar(
    filtro: FiltroUsuarios,
  ): Promise<{ total: number; items: UsuarioListado[] }> {
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<FilaUsuario & { total: string }>(
      `SELECT count(*) OVER () AS total,${SELECT_USUARIO}
         FROM usuarios u
         LEFT JOIN agentes ag ON ag.id_usuario = u.id_usuario AND ag.activo
         LEFT JOIN areas ap   ON ap.id_area = u.id_area_predeterminada
        WHERE ($1::text IS NULL
               OR u.nombre ILIKE $1 ESCAPE '\\'
               OR u.email  ILIKE $1 ESCAPE '\\')
          AND ($2::boolean IS NULL OR u.activo = $2)
          AND ($3::boolean IS NULL OR (ag.id_agente IS NOT NULL) = $3)
          AND ($4::text IS NULL OR EXISTS (
                SELECT 1 FROM usuarios_roles ur
                  JOIN roles r ON r.id_rol = ur.id_rol
                 WHERE ur.id_usuario = u.id_usuario AND r.nombre = $4))
          AND ($5::uuid IS NULL OR EXISTS (
                SELECT 1 FROM usuarios_clientes uc
                 WHERE uc.id_usuario = u.id_usuario AND uc.id_cliente = $5))
        ORDER BY u.nombre
        LIMIT $6 OFFSET $7`,
      [
        patron,
        filtro.activo ?? null,
        filtro.esAgente ?? null,
        filtro.rol ?? null,
        filtro.idCliente ?? null,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(mapearUsuario),
    };
  },

  async obtenerPorId(idUsuario: string): Promise<UsuarioDetalle | null> {
    const { rows } = await query<
      FilaUsuario & {
        fecha_actualizacion: Date;
        permisos: PermisoEfectivo[] | null;
      }
    >(
      `SELECT ${SELECT_USUARIO},
              u.fecha_actualizacion,
              (SELECT jsonb_agg(
                        jsonb_build_object('modulo',    x.modulo,
                                           'lectura',   x.lectura,
                                           'escritura', x.escritura)
                        ORDER BY x.modulo)
                 FROM (
                   SELECT m.codigo AS modulo,
                          bool_or(rp.lectura)   AS lectura,
                          bool_or(rp.escritura) AS escritura
                     FROM usuarios_roles ur
                     JOIN roles_permisos rp ON rp.id_rol = ur.id_rol
                     JOIN permisos p        ON p.id_permiso = rp.id_permiso
                     JOIN modulos m         ON m.id_modulo = p.id_modulo
                    WHERE ur.id_usuario = u.id_usuario AND m.activo
                    GROUP BY m.codigo
                 ) x) AS permisos
         FROM usuarios u
         LEFT JOIN agentes ag ON ag.id_usuario = u.id_usuario AND ag.activo
         LEFT JOIN areas ap   ON ap.id_area = u.id_area_predeterminada
        WHERE u.id_usuario = $1`,
      [idUsuario],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      ...mapearUsuario(f),
      permisos: f.permisos ?? [],
      fechaActualizacion: f.fecha_actualizacion.toISOString(),
    };
  },

  /** true si el email ya existe (comparacion case-insensitive). */
  async emailTomado(email: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1 FROM usuarios
        WHERE lower(email) = lower($1)
          AND ($2::uuid IS NULL OR id_usuario <> $2)`,
      [email, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  /**
   * Alta sin credencial usable.
   *
   * `contrasena_hash` recibe un centinela que ningun verificador de Argon2
   * puede igualar. No es el hash de una clave conocida: no existe ninguna
   * entrada que lo satisfaga, asi que la cuenta no se puede usar hasta que su
   * titular canjee la invitacion (A.5.17).
   */
  async crear(
    cliente: PoolClient,
    datos: {
      email: string;
      nombre: string;
      contrasenaHash: string;
      contrasenaCifrada: string | null;
      roles: string[];
      esAgente: boolean;
      idClientes: string[];
      idAreaPredeterminada: string | null;
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_usuario: string }>(
      `INSERT INTO usuarios (email, contrasena_hash, contrasena_cifrada, nombre, id_area_predeterminada)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_usuario`,
      [
        datos.email,
        datos.contrasenaHash,
        datos.contrasenaCifrada,
        datos.nombre,
        datos.idAreaPredeterminada,
      ],
    );

    const fila = rows[0];
    if (!fila) throw new Error('INSERT de usuario no devolvio fila');
    const idUsuario = fila.id_usuario;

    await this.reemplazarRoles(cliente, idUsuario, datos.roles);
    await this.reemplazarAgente(cliente, idUsuario, datos.esAgente);
    await this.reemplazarClientes(cliente, idUsuario, datos.idClientes);

    return idUsuario;
  },

  async actualizarContrasena(
    cliente: PoolClient,
    idUsuario: string,
    datos: { contrasenaHash: string; contrasenaCifrada: string },
  ): Promise<void> {
    await cliente.query(
      `UPDATE usuarios
          SET contrasena_hash = $2,
              contrasena_cifrada = $3
        WHERE id_usuario = $1`,
      [idUsuario, datos.contrasenaHash, datos.contrasenaCifrada],
    );
  },

  async obtenerContrasenaCifrada(idUsuario: string): Promise<{
    idUsuario: string;
    email: string;
    tieneContrasena: boolean;
    contrasenaCifrada: string | null;
  } | null> {
    const { rows } = await query<{
      id_usuario: string;
      email: string;
      tiene_contrasena: boolean;
      contrasena_cifrada: string | null;
    }>(
      `SELECT id_usuario,
              email,
              (contrasena_hash <> '!sin-credencial') AS tiene_contrasena,
              contrasena_cifrada
         FROM usuarios
        WHERE id_usuario = $1`,
      [idUsuario],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      idUsuario: f.id_usuario,
      email: f.email,
      tieneContrasena: f.tiene_contrasena,
      contrasenaCifrada: f.contrasena_cifrada,
    };
  },

  async actualizarDatos(
    cliente: PoolClient,
    idUsuario: string,
    cambios: {
      nombre?: string | undefined;
      activo?: boolean | undefined;
      idAreaPredeterminada?: string | null | undefined;
    },
  ): Promise<void> {
    const tocaArea = cambios.idAreaPredeterminada !== undefined;
    if (cambios.nombre === undefined && cambios.activo === undefined && !tocaArea) return;

    await cliente.query(
      `UPDATE usuarios
          SET nombre                = coalesce($2, nombre),
              activo                = coalesce($3, activo),
              id_area_predeterminada = CASE WHEN $4::boolean THEN $5::uuid ELSE id_area_predeterminada END
        WHERE id_usuario = $1`,
      [
        idUsuario,
        cambios.nombre ?? null,
        cambios.activo ?? null,
        tocaArea,
        tocaArea ? cambios.idAreaPredeterminada : null,
      ],
    );
  },

  /** Reemplaza el conjunto de roles por el indicado. */
  async reemplazarRoles(
    cliente: PoolClient,
    idUsuario: string,
    roles: string[],
  ): Promise<void> {
    await cliente.query(
      `DELETE FROM usuarios_roles
        WHERE id_usuario = $1
          AND id_rol NOT IN (SELECT id_rol FROM roles WHERE nombre = ANY($2::text[]))`,
      [idUsuario, roles],
    );

    const { rowCount } = await cliente.query(
      `INSERT INTO usuarios_roles (id_usuario, id_rol)
       SELECT $1, r.id_rol FROM roles r WHERE r.nombre = ANY($2::text[])
       ON CONFLICT (id_usuario, id_rol) DO NOTHING`,
      [idUsuario, roles],
    );

    /* Si no se inserto ni existia ninguno, algun nombre de rol no existe en
       la tabla. El esquema de entrada ya lo valida, asi que esto es una red
       de seguridad contra un catalogo de roles cambiado por abajo. */
    if ((rowCount ?? 0) === 0) {
      const { rowCount: tiene } = await cliente.query(
        `SELECT 1 FROM usuarios_roles WHERE id_usuario = $1`,
        [idUsuario],
      );
      if ((tiene ?? 0) === 0) {
        throw new Error('ninguno de los roles indicados existe en el catalogo');
      }
    }
  },

  async reemplazarAgente(
    cliente: PoolClient,
    idUsuario: string,
    esAgente: boolean,
  ): Promise<void> {
    if (esAgente) {
      /* Si la fila existe pero estaba desactivada, se reactiva: borrarla y
         recrearla cambiaria el id_agente y dejaria tickets apuntando a un
         agente que ya no existe. */
      await cliente.query(
        `INSERT INTO agentes (id_usuario) VALUES ($1)
         ON CONFLICT (id_usuario) DO UPDATE SET activo = true`,
        [idUsuario],
      );
    } else {
      /* Se desactiva, no se borra: los tickets historicos tienen que seguir
         mostrando quien los atendio. */
      await cliente.query(
        `UPDATE agentes SET activo = false WHERE id_usuario = $1`,
        [idUsuario],
      );
    }
  },

  async reemplazarClientes(
    cliente: PoolClient,
    idUsuario: string,
    idClientes: string[],
  ): Promise<void> {
    /* Se desactivan los vinculos que ya no estan en lugar de borrarlos: un
       ticket puede referenciar la fila de usuarios_clientes como solicitante
       y la FK lo impediria. */
    await cliente.query(
      `UPDATE usuarios_clientes
          SET activo = false
        WHERE id_usuario = $1
          AND NOT (id_cliente = ANY($2::uuid[]))`,
      [idUsuario, idClientes],
    );

    if (idClientes.length > 0) {
      await cliente.query(
        `INSERT INTO usuarios_clientes (id_usuario, id_cliente)
         SELECT $1, c FROM unnest($2::uuid[]) AS c
         ON CONFLICT (id_cliente, id_usuario) DO UPDATE SET activo = true`,
        [idUsuario, idClientes],
      );
    }
  },

  /** Catalogo de roles asignables. */
  async catalogoRoles(): Promise<RolCatalogo[]> {
    const { rows } = await query<{
      id_rol: string;
      nombre: string;
      descripcion: string | null;
    }>(`SELECT id_rol, nombre, descripcion FROM roles ORDER BY nombre`);

    return rows.map((f) => ({
      idRol: f.id_rol,
      nombre: f.nombre,
      descripcion: f.descripcion,
    }));
  },

  /**
   * true si alguno de esos roles concede ese permiso sobre ese modulo.
   *
   * Se consulta la base en lugar de asumir que "administrador" es el unico
   * rol que administra usuarios: si manana se crea otro rol con ese permiso,
   * esta comprobacion sigue siendo correcta sin tocar codigo.
   */
  async algunRolConcede(
    roles: string[],
    modulo: string,
    accion: 'lectura' | 'escritura',
  ): Promise<boolean> {
    if (roles.length === 0) return false;

    const columna = accion === 'lectura' ? 'rp.lectura' : 'rp.escritura';

    const { rowCount } = await query(
      `SELECT 1
         FROM roles r
         JOIN roles_permisos rp ON rp.id_rol = r.id_rol
         JOIN permisos p        ON p.id_permiso = rp.id_permiso
         JOIN modulos m         ON m.id_modulo = p.id_modulo
        WHERE r.nombre = ANY($1::text[])
          AND m.codigo = $2
          AND ${columna}
        LIMIT 1`,
      [roles, modulo],
    );
    return (rowCount ?? 0) > 0;
  },

  /** Partners que existen, para validar `idClientes` antes de vincular. */
  async clientesExistentes(idClientes: string[]): Promise<string[]> {
    if (idClientes.length === 0) return [];
    const { rows } = await query<{ id_partner: string }>(
      `SELECT id_partner FROM partners WHERE id_partner = ANY($1::uuid[])`,
      [idClientes],
    );
    return rows.map((f) => f.id_partner);
  },
};
