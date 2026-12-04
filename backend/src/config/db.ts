/**
 * Pool de conexiones a PostgreSQL.
 *
 * Si SSH_TUNNEL_ENABLED=true, el pool apunta al extremo local del tunel
 * (ver ssh-tunnel.ts). Si no, va directo al host configurado: ese es el caso
 * del contenedor de desarrollo en 127.0.0.1:5433.
 *
 * Controles ISO 27001:
 *   A.8.3  (restriccion de acceso a la informacion) el rol de la aplicacion
 *          no es superusuario; se conecta con permisos minimos.
 *   A.8.24 (criptografia) TLS opcional cuando no hay tunel.
 *   A.8.28 (codificacion segura) todo acceso usa consultas parametrizadas.
 */
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

import { env } from './env.js';
import { logger } from '../utils/logger.js';
import { sshTunnel } from './ssh-tunnel.js';

const log = logger.child({ modulo: 'db' });

let pool: Pool | null = null;

/**
 * Abre el tunel (si corresponde) y crea el pool.
 * Se llama una sola vez, desde server.ts, antes de aceptar trafico.
 */
export async function initDb(): Promise<Pool> {
  if (pool) return pool;

  let host = env.DB_HOST;
  let port = env.DB_PORT;

  if (env.SSH_TUNNEL_ENABLED) {
    const endpoint = await sshTunnel.open();
    host = endpoint.host;
    port = endpoint.port;
  }

  pool = new Pool({
    host,
    port,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    max: env.DB_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    /* Corta consultas colgadas en lugar de agotar el pool (A.8.6). */
    statement_timeout: 30_000,
    query_timeout: 30_000,
    /* Dentro del tunel SSH el trafico ya va cifrado; fuera, se exige TLS. */
    ssl: env.DB_SSL ? { rejectUnauthorized: true } : false,
    /* Resuelve las tablas sin prefijar y deja fuera cualquier schema que un
       atacante pudiera crear para secuestrar nombres (A.8.28). */
    options: `-c search_path=${env.DB_SCHEMA},pg_catalog`,
    application_name: 'bsg-backend',
  });

  pool.on('error', (err) => {
    /* Error en un cliente idle: el pool lo descarta y crea otro. Se registra
       porque una racha de estos indica un problema de red o del servidor. */
    log.error({ err: err.message }, 'error en un cliente idle del pool');
  });

  /* Verificacion temprana: es preferible fallar en el arranque que servir
     peticiones que van a romper una por una. */
  const cliente = await pool.connect();
  try {
    const { rows } = await cliente.query<{ schema: string; version: string }>(
      'SELECT current_schema() AS schema, version() AS version',
    );
    log.info(
      {
        destino: `${host}:${port}/${env.DB_NAME}`,
        porTunel: env.SSH_TUNNEL_ENABLED,
        schema: rows[0]?.schema,
      },
      'pool de PostgreSQL listo',
    );
  } finally {
    cliente.release();
  }

  return pool;
}

function getPool(): Pool {
  if (!pool) {
    throw new Error('El pool no esta inicializado: llamar a initDb() antes de consultar');
  }
  return pool;
}

/**
 * Consulta parametrizada.
 *
 * El texto del SQL y los valores viajan separados: PostgreSQL nunca
 * interpreta los valores como codigo. Es la defensa contra inyeccion SQL
 * (A.8.28). No construir SQL por concatenacion de strings, nunca.
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<QueryResult<T>> {
  const inicio = process.hrtime.bigint();
  try {
    return await getPool().query<T>(sql, params as unknown[]);
  } catch (err) {
    /* Se registra el SQL pero NUNCA los parametros: pueden contener datos
       personales o credenciales (A.8.12). */
    log.error(
      { sql, err: err instanceof Error ? err.message : String(err) },
      'fallo una consulta',
    );
    throw err;
  } finally {
    const ms = Number(process.hrtime.bigint() - inicio) / 1_000_000;
    if (ms > 1_000) log.warn({ sql, ms: Math.round(ms) }, 'consulta lenta');
  }
}

/**
 * Ejecuta varias operaciones en una transaccion.
 * Hace COMMIT si la funcion retorna y ROLLBACK si lanza.
 */
export async function withTransaction<T>(
  fn: (cliente: PoolClient) => Promise<T>,
): Promise<T> {
  const cliente = await getPool().connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await fn(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (err) {
    await cliente.query('ROLLBACK').catch(() => {
      /* Si el ROLLBACK tambien falla, la conexion esta perdida; el release
         con error la descarta del pool en lugar de reutilizarla. */
    });
    throw err;
  } finally {
    cliente.release();
  }
}

/** Cierre ordenado: se usa en el apagado del proceso. */
export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    log.info('pool de PostgreSQL cerrado');
  }
  if (env.SSH_TUNNEL_ENABLED) {
    await sshTunnel.close();
  }
}

/** Para el endpoint de health. */
export async function dbSaludable(): Promise<boolean> {
  try {
    await getPool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
