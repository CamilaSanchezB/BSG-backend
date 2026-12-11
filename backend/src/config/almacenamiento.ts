/**
 * Almacenamiento de archivos en disco.
 *
 * Toda la aritmetica de rutas vive aqui, en un solo lugar, y nada fuera de
 * este modulo construye una ruta de archivo. Esto es deliberado: la ruta se
 * arma con datos que vienen de la base (codigo de partner, uuids) y una ruta
 * mal armada es escritura o lectura fuera del directorio raiz.
 *
 * Estructura:
 *   <ARCHIVOS_RAIZ>/_pendientes/<idArchivo>.<ext>
 *   <ARCHIVOS_RAIZ>/clientes/<codigo>_<idCliente>/tickets/<idTicket>/<idArchivo>.<ext>
 *
 * En la base se guarda SOLO la parte relativa a la raiz, para que mover el
 * almacenamiento no obligue a reescribir filas.
 *
 * Por que no la razon social como segmento, que fue el pedido original:
 *   1. es texto libre editable, o sea entrada de usuario en una ruta de
 *      sistema de archivos ('../../etc' es un nombre de partner valido hoy);
 *   2. al renombrar el partner las rutas guardadas apuntan a una carpeta que
 *      ya no existe, y se pudren en silencio;
 *   3. dos razones sociales que normalizan al mismo slug colisionan contra el
 *      UNIQUE de archivos.ruta;
 *   4. acentos y ñ como nombre de directorio cruzando Windows -> volumen
 *      Docker -> Linux es el problema de encoding que este proyecto ya tuvo
 *      dos veces.
 * El `codigo` del partner conserva la legibilidad (un humano entra por SSH y
 * entiende que hay) sin ninguno de los cuatro: es corto, estable frente a un
 * cambio de razon social, y aun asi se sanitiza antes de usarse.
 */
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { env } from './env.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ modulo: 'almacenamiento' });

const PENDIENTES = '_pendientes';

/** Raiz absoluta y normalizada, para poder comprobar contencion. */
const RAIZ = path.resolve(env.ARCHIVOS_RAIZ);

/**
 * Deja un segmento de ruta seguro.
 *
 * Se aplica incluso al `codigo` del partner, que hoy es corto y alfanumerico:
 * el esquema no restringe sus caracteres, asi que confiar en que lo sea seria
 * confiar en una costumbre y no en una garantia.
 */
function sanitizarSegmento(valor: string): string {
  const limpio = valor
    .normalize('NFKD')
    /* Se descartan los diacriticos en lugar de transliterarlos: el objetivo
       es un nombre de directorio predecible, no uno bonito. */
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 32);
  /* Si no quedo nada utilizable, un marcador fijo antes que un segmento
       vacio, que colapsaria la ruta. */
  return limpio.length > 0 ? limpio : 'sin-codigo';
}

/** Segmento del cliente: legible y estable. */
export function segmentoCliente(codigo: string, idCliente: string): string {
  return `${sanitizarSegmento(codigo)}_${idCliente}`;
}

export function rutaRelativaPendiente(idArchivo: string, extension: string): string {
  return path.posix.join(PENDIENTES, `${idArchivo}.${extension}`);
}

export function rutaRelativaDefinitiva(args: {
  codigoCliente: string;
  idCliente: string;
  idTicket: string;
  idArchivo: string;
  extension: string;
}): string {
  return path.posix.join(
    'clientes',
    segmentoCliente(args.codigoCliente, args.idCliente),
    'tickets',
    args.idTicket,
    `${args.idArchivo}.${args.extension}`,
  );
}

/** Ruta definitiva para fotos/adjuntos de activos y logos QR de partners. */
export function rutaRelativaActivo(args: {
  carpeta: 'activos' | 'imputaciones' | 'mantenimientos' | 'logos-qr';
  idEntidad: string;
  idArchivo: string;
  extension: string;
}): string {
  return path.posix.join(
    'activos',
    args.carpeta,
    sanitizarSegmento(args.idEntidad),
    `${args.idArchivo}.${args.extension}`,
  );
}

/**
 * Resuelve una ruta relativa a absoluta y COMPRUEBA que quede dentro de la
 * raiz.
 *
 * Es la ultima defensa: aunque una ruta llegara contaminada desde la base,
 * aqui se corta. `path.resolve` colapsa los `..`, asi que la comparacion por
 * prefijo es significativa.
 */
export function rutaAbsoluta(rutaRelativa: string): string {
  const absoluta = path.resolve(RAIZ, rutaRelativa);
  if (absoluta !== RAIZ && !absoluta.startsWith(RAIZ + path.sep)) {
    throw new Error(`Ruta fuera del directorio raiz de archivos: ${rutaRelativa}`);
  }
  return absoluta;
}

/** Crea la raiz y el area de pendientes al arrancar. */
export async function initAlmacenamiento(): Promise<void> {
  await mkdir(path.join(RAIZ, PENDIENTES), { recursive: true });
  log.info({ raiz: RAIZ }, 'almacenamiento de archivos listo');
}

export async function guardarPendiente(
  idArchivo: string,
  extension: string,
  contenido: Buffer,
): Promise<string> {
  const relativa = rutaRelativaPendiente(idArchivo, extension);
  const absoluta = rutaAbsoluta(relativa);
  await mkdir(path.dirname(absoluta), { recursive: true });
  /* `wx` falla si el archivo ya existe: con un uuid no deberia pasar nunca, y
     si pasa es mejor un error que sobreescribir algo. */
  await writeFile(absoluta, contenido, { flag: 'wx' });
  return relativa;
}

/**
 * Mueve un archivo a su ubicacion definitiva.
 *
 * `rename` dentro del mismo sistema de archivos es atomico: no existe un
 * instante en el que el archivo este a medias en el destino.
 */
export async function moverADefinitiva(
  rutaOrigenRelativa: string,
  rutaDestinoRelativa: string,
): Promise<void> {
  const origen = rutaAbsoluta(rutaOrigenRelativa);
  const destino = rutaAbsoluta(rutaDestinoRelativa);
  await mkdir(path.dirname(destino), { recursive: true });
  await rename(origen, destino);
}

export function abrirLectura(rutaRelativa: string): Readable {
  return createReadStream(rutaAbsoluta(rutaRelativa));
}

export async function existe(rutaRelativa: string): Promise<boolean> {
  try {
    await stat(rutaAbsoluta(rutaRelativa));
    return true;
  } catch {
    return false;
  }
}

export async function borrar(rutaRelativa: string): Promise<void> {
  await rm(rutaAbsoluta(rutaRelativa), { force: true });
}

/**
 * Nombres de archivo que hay en el area de pendientes.
 * Lo usa la limpieza por TTL para detectar restos en disco sin fila en la
 * base (una subida que fallo despues de escribir).
 */
export async function listarPendientes(): Promise<string[]> {
  try {
    return await readdir(rutaAbsoluta(PENDIENTES));
  } catch {
    return [];
  }
}

export const AREA_PENDIENTES = PENDIENTES;
