/**
 * Cifrado simetrico autenticado (AES-256-GCM) para almacenar copias reversibles
 * de contrasenas visibles exclusivamente por el rol `superusuario`.
 *
 * Formato almacenado: `v1:<iv_base64url>:<tag_base64url>:<ciphertext_base64url>`
 *
 * La autenticacion de login NO usa esto: sigue verificando contra el hash
 * Argon2id (`usuarios.contrasena_hash`).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { env } from '../config/env.js';

const ALGORITMO = 'aes-256-gcm';
const PREFIJO_VERSION = 'v1';
const IV_BYTES = 12;

function derivarClave(secreto: string): Buffer {
  return createHash('sha256')
    .update('basalto:password-vault:v1:')
    .update(secreto)
    .digest();
}

function claveActiva(): Buffer {
  const fuente = env.PASSWORD_ENCRYPTION_KEY ?? env.JWT_SECRET;
  return derivarClave(fuente);
}

/** Cifra una contrasena en texto plano con AES-256-GCM. */
export function cifrarContrasena(contrasenaPlano: string, clave?: Buffer): string {
  const key = clave ?? claveActiva();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITMO, key, iv);
  const cifrado = Buffer.concat([cipher.update(contrasenaPlano, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    PREFIJO_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    cifrado.toString('base64url'),
  ].join(':');
}

/** Descifra una contrasena almacenada con `cifrarContrasena`. */
export function descifrarContrasena(valorCifrado: string, clave?: Buffer): string {
  const partes = valorCifrado.split(':');
  if (partes.length !== 4 || partes[0] !== PREFIJO_VERSION) {
    throw new Error('Formato de contrasena cifrada no reconocido');
  }

  const [, ivB64, tagB64, datosB64] = partes;
  if (!ivB64 || !tagB64 || !datosB64) {
    throw new Error('Datos incompletos en contrasena cifrada');
  }

  const key = clave ?? claveActiva();
  const decipher = createDecipheriv(ALGORITMO, key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));

  const plano = Buffer.concat([
    decipher.update(Buffer.from(datosB64, 'base64url')),
    decipher.final(),
  ]);

  return plano.toString('utf8');
}
