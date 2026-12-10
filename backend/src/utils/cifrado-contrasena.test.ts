import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { cifrarContrasena, descifrarContrasena } from './cifrado-contrasena.js';

const clavePrueba = createHash('sha256').update('clave-de-prueba-unitaria-32-bytes').digest();

describe('cifrado-contrasena', () => {
  it('cifra y descifra correctamente una contrasena con caracteres Unicode', () => {
    const original = 'Clave!Segura#2026_ñáéíóú';
    const cifrado = cifrarContrasena(original, clavePrueba);

    expect(cifrado.startsWith('v1:')).toBe(true);
    expect(cifrado).not.toContain(original);
    expect(descifrarContrasena(cifrado, clavePrueba)).toBe(original);
  });

  it('genera IVs distintos para la misma contrasena', () => {
    const a = cifrarContrasena('MismaClave123456', clavePrueba);
    const b = cifrarContrasena('MismaClave123456', clavePrueba);
    expect(a).not.toBe(b);
    expect(descifrarContrasena(a, clavePrueba)).toBe('MismaClave123456');
    expect(descifrarContrasena(b, clavePrueba)).toBe('MismaClave123456');
  });

  it('falla al descifrar si el texto cifrado fue alterado o con otra clave', () => {
    const cifrado = cifrarContrasena('ClaveOriginal1234', clavePrueba);
    const otraClave = createHash('sha256').update('otra-clave-distinta').digest();

    expect(() => descifrarContrasena(cifrado, otraClave)).toThrow();
    expect(() => descifrarContrasena(`${cifrado}x`, clavePrueba)).toThrow();
    expect(() => descifrarContrasena('formato-invalido', clavePrueba)).toThrow();
  });
});
