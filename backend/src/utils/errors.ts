/**
 * Errores de dominio con codigo HTTP.
 *
 * ISO 27001 A.8.28 (codificacion segura): el cliente recibe un mensaje
 * deliberadamente escueto, sin stack traces, nombres de tabla ni fragmentos
 * de SQL. El detalle tecnico queda solo en el log del servidor.
 */

export class AppError extends Error {
  readonly status: number;
  readonly codigo: string;
  /** Detalle para el log, nunca para la respuesta HTTP. */
  readonly detalleInterno?: unknown;

  constructor(
    status: number,
    codigo: string,
    mensaje: string,
    opciones?: { detalleInterno?: unknown; cause?: unknown },
  ) {
    super(mensaje, opciones?.cause !== undefined ? { cause: opciones.cause } : undefined);
    this.name = new.target.name;
    this.status = status;
    this.codigo = codigo;
    if (opciones?.detalleInterno !== undefined) {
      this.detalleInterno = opciones.detalleInterno;
    }
    Error.captureStackTrace?.(this, new.target);
  }
}

export class BadRequestError extends AppError {
  constructor(mensaje = 'Solicitud invalida', detalleInterno?: unknown) {
    super(400, 'SOLICITUD_INVALIDA', mensaje, { detalleInterno });
  }
}

/** 401: no sabemos quien sos. */
export class UnauthorizedError extends AppError {
  constructor(mensaje = 'No autenticado') {
    super(401, 'NO_AUTENTICADO', mensaje);
  }
}

/**
 * 403: sabemos quien sos y no te alcanza.
 *
 * Admite `campos` porque no todos los 403 son iguales y el cliente necesita
 * distinguirlos: "no tenes el permiso" y "tenes el permiso y justamente por
 * eso no te lo podes quitar" llegan con el mismo codigo NO_AUTORIZADO, y el
 * panel muestra un texto fijo para ese codigo. El `codigo` de cada campo es
 * lo que le permite escribir el mensaje preciso.
 */
export class ForbiddenError extends AppError {
  constructor(mensaje = 'No autorizado', campos?: unknown) {
    super(403, 'NO_AUTORIZADO', mensaje, { detalleInterno: campos });
  }
}

export class NotFoundError extends AppError {
  constructor(mensaje = 'Recurso no encontrado') {
    super(404, 'NO_ENCONTRADO', mensaje);
  }
}

export class ConflictError extends AppError {
  constructor(mensaje = 'Conflicto con el estado actual del recurso') {
    super(409, 'CONFLICTO', mensaje);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(mensaje = 'Demasiadas solicitudes') {
    super(429, 'DEMASIADAS_SOLICITUDES', mensaje);
  }
}

export function esAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}
