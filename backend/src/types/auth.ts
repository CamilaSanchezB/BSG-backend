/** Tipos del dominio de autenticacion y autorizacion. */

/** Modulos de la aplicacion; espeja `basalto.modulos.codigo`. */
export type Modulo =
  | 'usuarios'
  | 'partners'
  | 'tickets'
  /* Permite a un usuario de cliente ver TODOS los tickets de su organizacion
     y no solo los creados por el mismo. */
  | 'tickets_cliente'
  | 'productos'
  | 'precios'
  | 'comprobantes'
  | 'archivos'
  /* Separado de `archivos` a proposito: `archivos` habilita subir y bajar el
     adjunto de un ticket propio (lo necesita un usuario de cliente),
     `explorador` habilita navegar el arbol de archivos de todos los
     clientes, que es back office. Ver db/migraciones/005. */
  | 'explorador'
  /* Modulo financiero de cuentas, cajas (efectivo, banco, USD) e imputacion
     de gastos y comprobantes. Solo back office. Ver db/migraciones/017. */
  | 'cuentas'
  /* Modulo de control de activos, QR personalizables, mantenimientos e
     imputaciones. Ver db/migraciones/021. */
  | 'activos';

export type Accion = 'lectura' | 'escritura';

/** Permiso efectivo sobre un modulo, resuelto desde roles_permisos. */
export interface PermisoEfectivo {
  modulo: Modulo;
  lectura: boolean;
  escritura: boolean;
}

/**
 * Identidad del usuario en la peticion en curso.
 *
 * A.5.15 (control de acceso): se arrastra tambien el alcance del usuario
 * (de que partners puede ver datos) para que las consultas lo apliquen. Un
 * usuario de cliente no debe poder leer tickets de otro cliente ni cambiando
 * el id en la URL.
 */
export interface AreaResumen {
  idArea: string;
  nombre: string;
}

export interface UsuarioAutenticado {
  idUsuario: string;
  email: string;
  nombre: string;
  roles: string[];
  permisos: PermisoEfectivo[];
  /** id_agente si el usuario es un agente interno. */
  idAgente: string | null;
  /** Filas de usuarios_clientes del usuario (un usuario puede servir a varios). */
  vinculosCliente: VinculoCliente[];
  /** Derivado de vinculosCliente; vacio = usuario interno, sin restriccion. */
  partnersHabilitados: string[];
  /** Area predeterminada activa para usuarios de cliente al cargar tickets. */
  areaPredeterminada?: AreaResumen | null;
}

/**
 * Vinculo usuario <-> partner, tal como lo guarda `usuarios_clientes`.
 *
 * Se necesitan las DOS puntas: `tickets.id_usuario_cliente` referencia la
 * fila de usuarios_clientes, y la FK compuesta de la base exige que ese
 * vinculo corresponda al mismo partner del ticket.
 */
export interface VinculoCliente {
  idUsuarioCliente: string;
  idCliente: string;
}

/** Contenido del JWT de acceso. Minimo imprescindible: no es un almacen. */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  /** Tipo de token, para que un refresh no sirva como access. */
  typ: 'access' | 'refresh';
}

/* PENDIENTE (A.8.5): para invalidar los tokens ya emitidos al cambiar la
   contrasena hace falta un contador de version de credencial en la base:

     ALTER TABLE basalto.usuarios
       ADD COLUMN credencial_version integer NOT NULL DEFAULT 1;

   Se incluiria en el payload y se compararia en `authenticate`. Hoy la
   revocacion solo es inmediata via `usuarios.activo`. */
