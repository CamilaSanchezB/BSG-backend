/**
 * Maquina de estados de los tickets.
 *
 * Modulo puro: no toca la base ni HTTP, asi que se testea sin levantar nada.
 *
 * Por que vive en codigo y no en la base: son reglas de negocio que cambian
 * con revision y despliegue, no datos de catalogo. Lo que SI vive en la base
 * es `estados_tickets.es_final`, que decide si se completa `fecha_cierre`;
 * esta tabla solo decide que movimientos estan permitidos.
 *
 * Los codigos tienen que coincidir con `estados_tickets.codigo` del seed. Si
 * se agrega un estado en la base y no aca, queda sin transiciones de entrada
 * ni de salida: el ticket no podria llegar a el ni salir.
 */

export const ESTADOS = [
  'nuevo',
  'asignado',
  'en_progreso',
  'en_espera',
  'resuelto',
  'cerrado',
  'cancelado',
] as const;

export type EstadoTicket = (typeof ESTADOS)[number];

/**
 * Transiciones permitidas a un AGENTE interno.
 *
 * Flujo propuesto, pensado para revisarse:
 *   nuevo -> asignado -> en_progreso -> resuelto -> cerrado
 * con `en_espera` para cuando la pelota esta del lado del cliente,
 * `cancelado` disponible mientras el ticket este abierto, y reapertura desde
 * `resuelto` si la solucion no sirvio.
 *
 * `cerrado` y `cancelado` no tienen salida: son definitivos. Si hace falta
 * reabrir un ticket cerrado, se abre uno nuevo y se cita el anterior. Esto es
 * deliberado: un ticket que puede resucitar indefinidamente hace que las
 * metricas de resolucion no signifiquen nada.
 */
const TRANSICIONES_AGENTE: Record<EstadoTicket, readonly EstadoTicket[]> = {
  nuevo: ['asignado', 'en_progreso', 'cancelado'],
  asignado: ['en_progreso', 'en_espera', 'cancelado'],
  en_progreso: ['en_espera', 'resuelto', 'cancelado'],
  en_espera: ['en_progreso', 'resuelto', 'cancelado'],
  resuelto: ['cerrado', 'en_progreso'],
  cerrado: [],
  cancelado: [],
};

/**
 * Transiciones permitidas a un USUARIO DE CLIENTE.
 *
 * Solo puede confirmar que la solucion le sirvio. No puede cambiar prioridad
 * ni reasignar: eso es gestion interna (A.5.15, menor privilegio).
 *
 * PENDIENTE DE DEFINICION: si el cliente deberia poder cancelar un ticket
 * propio todavia sin atender (`nuevo -> cancelado`). Hoy no puede, porque es
 * una decision de producto que no esta tomada.
 */
const TRANSICIONES_CLIENTE: Record<EstadoTicket, readonly EstadoTicket[]> = {
  nuevo: [],
  asignado: [],
  en_progreso: [],
  en_espera: [],
  resuelto: ['cerrado'],
  cerrado: [],
  cancelado: [],
};

export function esEstadoConocido(valor: string): valor is EstadoTicket {
  return (ESTADOS as readonly string[]).includes(valor);
}

/**
 * Estados a los que ESTE usuario puede mover ESTE ticket.
 *
 * Es lo que se devuelve en el detalle del ticket para que el panel arme el
 * selector sin reimplementar estas reglas: si cambian aca, la UI se adapta
 * sola en el siguiente pedido.
 */
export function transicionesPosibles(
  actual: EstadoTicket,
  esAgente: boolean,
): EstadoTicket[] {
  const tabla = esAgente ? TRANSICIONES_AGENTE : TRANSICIONES_CLIENTE;
  return [...tabla[actual]];
}

export function esTransicionValida(
  actual: EstadoTicket,
  siguiente: EstadoTicket,
  esAgente: boolean,
): boolean {
  /* Mover un ticket al estado que ya tiene no es una transicion: se trata
     como invalido para que el cliente no crea que hizo algo. */
  if (actual === siguiente) return false;
  return transicionesPosibles(actual, esAgente).includes(siguiente);
}
