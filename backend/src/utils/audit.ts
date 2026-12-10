/**
 * Pista de auditoria.
 *
 * ISO 27001 A.8.15 (registro de eventos) y A.5.28 (recoleccion de evidencia):
 * un auditor va a pedir evidencia de QUIEN hizo QUE, CUANDO y DESDE DONDE
 * sobre los datos sensibles. Eso no sale de los logs de acceso HTTP: hay que
 * emitirlo explicitamente en los puntos donde ocurre la decision.
 *
 * Esta implementacion escribe al log estructurado. Para certificar hace falta
 * ademas que ese destino sea append-only y con retencion definida (ver
 * docs/seguridad/ISO-27001-controles.md).
 */
import { logger } from './logger.js';

const auditLogger = logger.child({ canal: 'auditoria' });

/** Acciones auditables. Mantener el enum cerrado facilita construir informes. */
export type AccionAuditada =
  | 'login.exito'
  | 'login.fallido'
  | 'login.bloqueado'
  | 'logout'
  | 'password.cambiada'
  | 'password.reseteada'
  | 'password.visualizada'
  | 'permiso.denegado'
  | 'usuario.creado'
  | 'usuario.desactivado'
  | 'rol.asignado'
  | 'rol.revocado'
  | 'rol.creado'
  | 'rol.modificado'
  | 'rol.eliminado'
  | 'registro.creado'
  | 'registro.modificado'
  | 'registro.eliminado'
  | 'datos.exportados'
  | 'config.modificada';

export interface EventoAuditoria {
  accion: AccionAuditada;
  /** Usuario que ejecuta la accion; null para intentos no autenticados. */
  idUsuario: string | null;
  /** Entidad afectada, p. ej. "tickets" o "usuarios". */
  entidad?: string;
  /** Identificador de la fila afectada. */
  idEntidad?: string;
  resultado: 'exito' | 'fallo';
  ip?: string | undefined;
  userAgent?: string | undefined;
  /** Correlaciona el evento con la peticion HTTP que lo origino. */
  requestId?: string | undefined;
  /**
   * Contexto adicional. No incluir aqui contrasenas, tokens ni datos
   * personales que no sean imprescindibles para la auditoria.
   */
  metadatos?: Record<string, unknown>;
}

export function auditar(evento: EventoAuditoria): void {
  /* Siempre nivel info, incluso los fallos: un fallo de autorizacion es un
     evento esperado del sistema, no un error de la aplicacion. Mantenerlos
     en el mismo nivel evita que se pierdan al subir LOG_LEVEL. */
  auditLogger.info(
    {
      ...evento,
      /* Momento del hecho, no del volcado del log. */
      ocurridoEn: new Date().toISOString(),
    },
    `auditoria: ${evento.accion}`,
  );
}
