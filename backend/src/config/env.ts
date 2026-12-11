/**
 * Validacion de configuracion al arranque.
 *
 * ISO 27001 A.8.9 (gestion de configuraciones): el proceso no arranca con
 * configuracion incompleta o invalida. Un backend que levanta con un secreto
 * vacio y falla recien al primer login es un riesgo de disponibilidad y de
 * control de acceso.
 *
 * ISO 27001 A.8.31 (separacion de entornos): NODE_ENV es explicito y las
 * validaciones se endurecen en produccion.
 */
import 'dotenv/config';
import { z } from 'zod';

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const emptyToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /* Origenes permitidos para CORS, separados por coma. Nunca "*" con
     credenciales: seria exponer la API a cualquier sitio. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),

  /* --- PostgreSQL ------------------------------------------------------- */
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_SCHEMA: z.string().min(1).default('basalto'),
  DB_POOL_MAX: z.coerce.number().int().positive().max(100).default(10),
  /* A.8.24 (uso de criptografia): TLS hasta la base. Se puede desactivar
     solo cuando el trafico ya viaja dentro del tunel SSH o en local. */
  DB_SSL: booleanish.default('false'),

  /* --- Tunel SSH hacia PostgreSQL --------------------------------------- */
  SSH_TUNNEL_ENABLED: booleanish.default('false'),
  SSH_HOST: z.string().optional(),
  SSH_PORT: z.coerce.number().int().positive().default(22),
  SSH_USER: z.string().optional(),
  /* Ruta a la clave privada FUERA del repositorio. A.8.24: no se admite
     autenticacion por contrasena contra el bastion. */
  SSH_PRIVATE_KEY_PATH: z.string().optional(),
  SSH_PRIVATE_KEY_PASSPHRASE: z.string().optional(),
  /* Huella del host (SHA256:...) para validar la identidad del servidor.
     Sin esto el tunel es vulnerable a man-in-the-middle. */
  SSH_HOST_FINGERPRINT: z.string().optional(),
  /* Destino del otro lado del tunel, visto desde el bastion. */
  SSH_REMOTE_DB_HOST: z.string().default('127.0.0.1'),
  SSH_REMOTE_DB_PORT: z.coerce.number().int().positive().default(5432),
  /* Puerto local donde se publica el tunel. 0 = el SO elige uno libre. */
  SSH_LOCAL_PORT: z.coerce.number().int().min(0).default(0),

  /* --- Autenticacion ---------------------------------------------------- */
  /* A.8.5 (autenticacion segura). 32 bytes de entropia como minimo. */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  /* A.5.15: ventana de inactividad antes de cerrar sesion, en minutos. */
  SESSION_IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(30),

  /* Vigencia del token de invitacion para definir la contrasena inicial.
     Corto a proposito: un enlace que da acceso a una cuenta no deberia vivir
     mas que el tiempo razonable para que alguien lo use (A.5.17). Si vence,
     el administrador reenvia la invitacion. */
  INVITACION_HORAS_VALIDEZ: z.coerce.number().int().positive().max(336).default(72),

  /* Clave dedicada para cifrar copias reversibles de contrasenas visibles
     unicamente por el rol superusuario (AES-256-GCM). Si no se configura, se
     deriva una clave dedicada desde JWT_SECRET mediante HKDF/SHA-256. */
  PASSWORD_ENCRYPTION_KEY: z.preprocess(
    emptyToUndefined,
    z.string().min(32, 'PASSWORD_ENCRYPTION_KEY debe tener al menos 32 caracteres').optional(),
  ),

  /* --- Correo SMTP (invitaciones y restablecimientos) ------------------- */
  /* URL base del panel frontend para armar los enlaces enviados por correo. */
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  SMTP_HOST: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanish.default('false'),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SMTP_PASS: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  SMTP_FROM: z.string().trim().min(1).default('BASALTO <no-reply@basalto.local>'),

  /* --- Archivos adjuntos (A.8.7 / A.8.12) ------------------------------- */
  /* Raiz del almacenamiento. Tiene que estar FUERA del repositorio y fuera de
     cualquier directorio servido estaticamente: la descarga pasa siempre por
     GET /archivos/:id, que revalida el alcance del usuario. */
  ARCHIVOS_RAIZ: z.string().min(1).default('/var/lib/basalto/archivos'),
  /* Por archivo. Multer corta la subida al superarlo, antes de parsear el
     cuerpo completo. */
  ARCHIVOS_TAMANO_MAX_MB: z.coerce.number().int().positive().max(100).default(10),
  /* Cuanto vive un archivo subido y nunca vinculado a un ticket. La subida en
     dos pasos deja huerfanos si alguien abandona el formulario. */
  ARCHIVOS_TTL_PENDIENTES_HORAS: z.coerce.number().int().positive().max(168).default(24),

  /* --- Limites de abuso (A.8.6 gestion de capacidad / A.8.20 redes) ----- */
  RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(10),

  /* --- Sincronizacion diaria de cotizacion USD oficial (DolarAPI) ------- */
  DOLAR_SYNC_ENABLED: booleanish.default('true'),
  DOLAR_API_URL: z.string().url().default('https://dolarapi.com/v1/dolares/oficial'),
  DOLAR_SYNC_TZ: z.string().min(1).default('America/Argentina/Buenos_Aires'),
  DOLAR_SYNC_HORA: z.coerce.number().int().min(0).max(23).default(8),
});

const envSchema = baseSchema
  .superRefine((env, ctx) => {
    /* Si el tunel esta activo, sus parametros dejan de ser opcionales. */
    if (env.SSH_TUNNEL_ENABLED) {
      for (const key of ['SSH_HOST', 'SSH_USER', 'SSH_PRIVATE_KEY_PATH'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} es obligatorio cuando SSH_TUNNEL_ENABLED=true`,
          });
        }
      }
      if (env.NODE_ENV === 'production' && !env.SSH_HOST_FINGERPRINT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SSH_HOST_FINGERPRINT'],
          message:
            'SSH_HOST_FINGERPRINT es obligatorio en produccion: sin verificar la ' +
            'identidad del host el tunel queda expuesto a man-in-the-middle',
        });
      }
    }

    /* Endurecimiento especifico de produccion. */
    if (env.NODE_ENV === 'production') {
      if (env.CORS_ORIGINS.includes('*')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS no puede ser "*" en produccion',
        });
      }
      if (env.CORS_ORIGINS.some((o) => o.startsWith('http://'))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS debe usar HTTPS en produccion (A.8.24)',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  /* Se listan los nombres de las variables en falta, nunca sus valores:
     un log de arranque no debe filtrar secretos (A.8.12). */
  const detalle = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || '(raiz)'}: ${i.message}`)
    .join('\n');
  // eslint-disable-next-line no-console -- el logger todavia no existe aqui
  console.error(`Configuracion invalida; el proceso no arranca:\n${detalle}`);
  process.exit(1);
}

export const env: Env = parsed.data;

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
