/**
 * Controlador de autenticacion.
 *
 * ISO 27001 A.8.5: el refresh token viaja en una cookie HttpOnly + Secure +
 * SameSite=Strict, no en el cuerpo de la respuesta. Un token en localStorage
 * es legible por cualquier XSS; en una cookie HttpOnly, no.
 * El access token si va en el cuerpo: es de vida corta y el frontend lo
 * mantiene en memoria, nunca en disco.
 */
import type { CookieOptions, RequestHandler, Response } from 'express';

import { authService } from '../services/auth.service.js';
import {
  firmarAccessToken,
  firmarRefreshToken,
  verificarRefreshToken,
} from '../middlewares/authenticate.js';
import { isProduction } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { LoginBody } from '../schemas/auth.schema.js';
import type { UsuarioAutenticado } from '../types/auth.js';

const COOKIE_REFRESH = 'bsg_refresh';

const opcionesCookie: CookieOptions = {
  httpOnly: true,
  /* En desarrollo sobre http://localhost, Secure impediria la cookie. */
  secure: isProduction,
  sameSite: 'strict',
  /* Acotada a /auth: la cookie no se manda en ninguna otra llamada de la API,
     que es justo lo que se quiere de un refresh token. */
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function enviarRefresh(res: Response, token: string): void {
  res.cookie(COOKIE_REFRESH, token, opcionesCookie);
}

/**
 * Forma publica del usuario. Un solo lugar para que login, refresh y /yo no
 * se desincronicen. Nunca incluye el hash ni datos internos.
 */
function vistaUsuario(u: UsuarioAutenticado) {
  return {
    idUsuario: u.idUsuario,
    email: u.email,
    nombre: u.nombre,
    roles: u.roles,
    permisos: u.permisos,
    esAgente: u.idAgente !== null,
    areaPredeterminada: u.areaPredeterminada ?? null,
  };
}

export const authController = {
  login: (async (req, res) => {
    const { email, contrasena } = req.body as LoginBody;

    const { usuario } = await authService.login(email, contrasena, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
      requestId: req.requestId,
    });

    const payload = { sub: usuario.idUsuario, email: usuario.email };

    enviarRefresh(res, firmarRefreshToken(payload));

    res.status(200).json({
      accessToken: firmarAccessToken(payload),
      usuario: vistaUsuario(usuario),
    });
  }) satisfies RequestHandler as RequestHandler,

  /**
   * Canjea la cookie de refresh por un access token nuevo.
   *
   * Es el arranque de la aplicacion: el access token vive en memoria, asi que
   * tras recargar la pagina esta es la unica forma de recuperar la sesion sin
   * persistir el token en disco (que violaria A.8.5).
   *
   * Se rota el refresh token en cada canje: acorta la ventana de utilidad de
   * una cookie robada. No la elimina — sin una lista de revocacion en base,
   * el token viejo sigue siendo valido hasta que expire. Esa es la siguiente
   * mejora pendiente.
   */
  refrescar: (async (req, res) => {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const token = cookies?.[COOKIE_REFRESH];

    if (!token) throw new UnauthorizedError('Sesion no iniciada');

    const payload = verificarRefreshToken(token);

    /* Se recarga de la base: si el usuario fue desactivado o perdio roles
       mientras su cookie seguia viva, el refresh falla o refleja el cambio. */
    const usuario = await authService.cargarUsuarioAutenticado(payload.sub);

    if (!usuario) {
      /* Cookie valida de un usuario que ya no puede entrar: se limpia para
         que el frontend no quede reintentando. */
      res.clearCookie(COOKIE_REFRESH, { ...opcionesCookie, maxAge: undefined });
      auditar({
        accion: 'login.fallido',
        idUsuario: payload.sub,
        resultado: 'fallo',
        ip: req.ip,
        userAgent: req.get('user-agent'),
        requestId: req.requestId,
        metadatos: { motivo: 'refresh de usuario inexistente o desactivado' },
      });
      throw new UnauthorizedError('Sesion expirada');
    }

    const nuevo = { sub: usuario.idUsuario, email: usuario.email };

    enviarRefresh(res, firmarRefreshToken(nuevo));

    res.status(200).json({
      accessToken: firmarAccessToken(nuevo),
      usuario: vistaUsuario(usuario),
    });
  }) satisfies RequestHandler as RequestHandler,

  /** Identidad vigente. Util para revalidar sin rotar el refresh token. */
  yo: (async (req, res) => {
    if (!req.usuario) throw new UnauthorizedError();
    res.status(200).json(vistaUsuario(req.usuario));
  }) satisfies RequestHandler as RequestHandler,

  logout: (async (req, res) => {
    res.clearCookie(COOKIE_REFRESH, { ...opcionesCookie, maxAge: undefined });

    auditar({
      accion: 'logout',
      idUsuario: req.usuario?.idUsuario ?? null,
      resultado: 'exito',
      ip: req.ip,
      requestId: req.requestId,
    });

    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
