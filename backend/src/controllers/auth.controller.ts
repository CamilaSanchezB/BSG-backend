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
import { firmarAccessToken, firmarRefreshToken } from '../middlewares/authenticate.js';
import { isProduction } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { LoginBody } from '../schemas/auth.schema.js';

const COOKIE_REFRESH = 'bsg_refresh';

const opcionesCookie: CookieOptions = {
  httpOnly: true,
  /* En desarrollo sobre http://localhost, Secure impediria la cookie. */
  secure: isProduction,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function enviarRefresh(res: Response, token: string): void {
  res.cookie(COOKIE_REFRESH, token, opcionesCookie);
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
      /* Lo que el frontend necesita para pintar el menu. Nunca el hash. */
      usuario: {
        idUsuario: usuario.idUsuario,
        email: usuario.email,
        nombre: usuario.nombre,
        roles: usuario.roles,
        permisos: usuario.permisos,
        esAgente: usuario.idAgente !== null,
      },
    });
  }) satisfies RequestHandler as RequestHandler,

  /** Devuelve la identidad vigente; el frontend la usa para rehidratar. */
  yo: (async (req, res) => {
    if (!req.usuario) throw new UnauthorizedError();
    const u = req.usuario;

    res.status(200).json({
      idUsuario: u.idUsuario,
      email: u.email,
      nombre: u.nombre,
      roles: u.roles,
      permisos: u.permisos,
      esAgente: u.idAgente !== null,
    });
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
