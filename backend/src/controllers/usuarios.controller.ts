/** Controlador de administracion de usuarios. */
import type { Request, RequestHandler, Response } from 'express';

import { usuariosService } from '../services/usuarios.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import type { SolicitarRestablecimientoBody } from '../schemas/auth.schema.js';
import type {
  ActualizarUsuarioBody,
  CanjearInvitacionBody,
  CrearUsuarioBody,
  ListarUsuariosQuery,
  RestablecerContrasenaBody,
  TokenParams,
  UsuarioIdParams,
} from '../schemas/usuarios.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

export const usuariosController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarUsuariosQuery;

    const resultado = await usuariosService.listar({
      pagina: q.pagina,
      porPagina: q.porPagina,
      busqueda: q.busqueda,
      activo: q.activo,
      esAgente: q.esAgente,
      rol: q.rol,
      idCliente: q.idCliente,
    });

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  obtener: (async (req, res: Response) => {
    const { id } = req.params as unknown as UsuarioIdParams;
    res.status(200).json(await usuariosService.obtener(id));
  }) satisfies RequestHandler as RequestHandler,

  roles: (async (_req, res: Response) => {
    res.status(200).json({ items: await usuariosService.catalogoRoles() });
  }) satisfies RequestHandler as RequestHandler,

  crear: (async (req, res: Response) => {
    const body = req.body as CrearUsuarioBody;

    const creado = await usuariosService.crear(
      actorDe(req),
      {
        email: body.email,
        nombre: body.nombre,
        roles: body.roles,
        esAgente: body.esAgente,
        idClientes: body.idClientes,
        idAreaPredeterminada: body.idAreaPredeterminada,
        contrasena: body.contrasena,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).location(`/api/v1/usuarios/${creado.idUsuario}`).json(creado);
  }) satisfies RequestHandler as RequestHandler,

  actualizar: (async (req, res: Response) => {
    const { id } = req.params as unknown as UsuarioIdParams;
    const body = req.body as ActualizarUsuarioBody;

    const actualizado = await usuariosService.actualizar(
      actorDe(req),
      id,
      {
        nombre: body.nombre,
        activo: body.activo,
        roles: body.roles,
        esAgente: body.esAgente,
        idClientes: body.idClientes,
        idAreaPredeterminada: body.idAreaPredeterminada,
      },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(actualizado);
  }) satisfies RequestHandler as RequestHandler,

  reenviarInvitacion: (async (req, res: Response) => {
    const { id } = req.params as unknown as UsuarioIdParams;

    const resultado = await usuariosService.reenviarInvitacion(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });

    res.status(201).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  restablecerContrasena: (async (req, res: Response) => {
    const { id } = req.params as unknown as UsuarioIdParams;
    const body = req.body as RestablecerContrasenaBody;

    const resultado = await usuariosService.restablecerContrasena(
      actorDe(req),
      id,
      { modo: body.modo, contrasena: body.contrasena },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  verContrasena: (async (req, res: Response) => {
    const { id } = req.params as unknown as UsuarioIdParams;

    const resultado = await usuariosService.verContrasena(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(resultado);
  }) satisfies RequestHandler as RequestHandler,

  // --- Publico: no hay sesion todavia -------------------------------------

  solicitarRestablecimientoPublico: (async (req, res: Response) => {
    const body = req.body as SolicitarRestablecimientoBody;

    await usuariosService.solicitarRestablecimientoPublico(body.email, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
      requestId: req.requestId,
    });

    /* 204 uniforme: nunca confirma si el email existe o esta activo. */
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,

  validarInvitacion: (async (req, res: Response) => {
    const { token } = req.params as unknown as TokenParams;
    res.status(200).json(await usuariosService.validarInvitacion(token));
  }) satisfies RequestHandler as RequestHandler,

  canjearInvitacion: (async (req, res: Response) => {
    const body = req.body as CanjearInvitacionBody;

    await usuariosService.canjearInvitacion(body.token, body.contrasena, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
      requestId: req.requestId,
    });

    /* 204: no se devuelve sesion. El usuario inicia sesion normalmente con la
       contrasena que acaba de definir, por el mismo camino que siempre. */
    res.status(204).send();
  }) satisfies RequestHandler as RequestHandler,
};
