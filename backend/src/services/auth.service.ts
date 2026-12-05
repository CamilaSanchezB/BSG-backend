/**
 * Servicio de autenticacion: aqui vive la regla de negocio.
 *
 * Controles ISO 27001:
 *   A.8.5  autenticacion segura (Argon2id, mensajes de error uniformes)
 *   A.5.17 informacion de autenticacion (nunca se devuelve el hash)
 *   A.8.15 registro de eventos (todo intento de login se audita)
 */
import { hash, verify } from '@node-rs/argon2';

import { usuariosRepository } from '../repositories/usuarios.repository.js';
import { UnauthorizedError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

/**
 * Parametros de Argon2id. Referencia: OWASP Password Storage Cheat Sheet.
 * Subir `memoryCost` es lo que mas encarece un ataque por GPU.
 */
const ARGON2_OPCIONES = {
  /* argon2id */
  algorithm: 2 as const,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

/**
 * Hash de descarte, para gastar el mismo tiempo cuando el email no existe.
 * Sin esto, la diferencia de latencia entre "usuario inexistente" y
 * "contrasena incorrecta" permite enumerar cuentas validas.
 */
const HASH_SENUELO =
  '$argon2id$v=19$m=19456,t=2,p=1$c2VuaG90ZWxvc2VuaHVlbG8$0Vn1Qm1aGQ1dH8nF8xqk2eQ1pP6Jk0nB3cW5rZ8tY9A';

/**
 * Centinela que ocupa `contrasena_hash` mientras el usuario no canjeo su
 * invitacion.
 *
 * No es el hash de ninguna clave: es un valor que Argon2 no puede ni parsear,
 * asi que no existe ninguna entrada que lo satisfaga. El usuario no puede
 * entrar hasta definir su propia contrasena (ISO 27001 A.5.17).
 */
export const CENTINELA_SIN_CREDENCIAL = '!sin-credencial';

export interface ResultadoLogin {
  usuario: UsuarioAutenticado;
}

export const authService = {
  /** Genera el hash para guardar en `usuarios.contrasena_hash`. */
  async hashearContrasena(contrasena: string): Promise<string> {
    return hash(contrasena, ARGON2_OPCIONES);
  },

  /**
   * Valida credenciales. Lanza 401 con el MISMO mensaje en todos los casos
   * (email inexistente, contrasena incorrecta, usuario desactivado) para no
   * filtrar que cuentas existen.
   */
  async login(
    email: string,
    contrasena: string,
    contexto: { ip?: string | undefined; userAgent?: string | undefined; requestId: string },
  ): Promise<ResultadoLogin> {
    const credencialInvalida = new UnauthorizedError('Credenciales invalidas');

    const usuario = await usuariosRepository.buscarPorEmail(email);

    if (!usuario) {
      /* Verificacion contra el senuelo: iguala el tiempo de respuesta. */
      await verify(HASH_SENUELO, contrasena).catch(() => false);
      auditar({
        accion: 'login.fallido',
        idUsuario: null,
        resultado: 'fallo',
        ip: contexto.ip,
        userAgent: contexto.userAgent,
        requestId: contexto.requestId,
        metadatos: { motivo: 'email inexistente' },
      });
      throw credencialInvalida;
    }

    /* Cuenta sin credencial (invitacion pendiente). Se gasta el mismo tiempo
       contra el senuelo y se responde el 401 indistinguible de siempre: que
       la cuenta exista pero este sin activar no deberia poder deducirse. */
    const sinCredencial = usuario.contrasenaHash === CENTINELA_SIN_CREDENCIAL;

    const coincide = sinCredencial
      ? await verify(HASH_SENUELO, contrasena)
          .then(() => false)
          .catch(() => false)
      : await verify(usuario.contrasenaHash, contrasena).catch(() => false);

    if (!coincide || !usuario.activo) {
      auditar({
        accion: 'login.fallido',
        idUsuario: usuario.idUsuario,
        resultado: 'fallo',
        ip: contexto.ip,
        userAgent: contexto.userAgent,
        requestId: contexto.requestId,
        metadatos: {
          motivo: sinCredencial
            ? 'invitacion pendiente de canje'
            : coincide
              ? 'usuario desactivado'
              : 'contrasena incorrecta',
        },
      });
      throw credencialInvalida;
    }

    const ctx = await usuariosRepository.cargarContexto(usuario.idUsuario);
    if (!ctx) throw credencialInvalida;

    auditar({
      accion: 'login.exito',
      idUsuario: usuario.idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      userAgent: contexto.userAgent,
      requestId: contexto.requestId,
    });

    return { usuario: ctx };
  },

  /**
   * Recarga la identidad en cada peticion autenticada.
   * Devuelve null si el usuario ya no existe o fue desactivado, para que un
   * JWT todavia vigente deje de servir de inmediato (A.5.18).
   */
  async cargarUsuarioAutenticado(idUsuario: string): Promise<UsuarioAutenticado | null> {
    return usuariosRepository.cargarContexto(idUsuario);
  },
};
