/**
 * Rutas del modulo usuarios.
 *
 * "Ser administrador" y "tener escritura sobre usuarios" son la misma cosa:
 * no hay un rol especial ni un flag aparte. El permiso de modulo ya viaja en
 * `usuario.permisos`, asi que el panel decide con eso y el backend revalida
 * aca (A.5.15).
 */
import { Router } from 'express';

import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { usuariosController } from '../controllers/usuarios.controller.js';
import {
  actualizarUsuarioBody,
  crearUsuarioBody,
  listarUsuariosQuery,
  restablecerContrasenaBody,
  usuarioIdParams,
} from '../schemas/usuarios.schema.js';

export const usuariosRouter = Router();

usuariosRouter.use(authenticate);

usuariosRouter.get(
  '/',
  authorize('usuarios', 'lectura'),
  validate({ query: listarUsuariosQuery }),
  usuariosController.listar,
);

usuariosRouter.post(
  '/',
  authorize('usuarios', 'escritura'),
  validate({ body: crearUsuarioBody }),
  usuariosController.crear,
);

usuariosRouter.get(
  '/:id',
  authorize('usuarios', 'lectura'),
  validate({ params: usuarioIdParams }),
  usuariosController.obtener,
);

usuariosRouter.patch(
  '/:id',
  authorize('usuarios', 'escritura'),
  validate({ params: usuarioIdParams, body: actualizarUsuarioBody }),
  usuariosController.actualizar,
);

usuariosRouter.post(
  '/:id/invitacion',
  authorize('usuarios', 'escritura'),
  validate({ params: usuarioIdParams }),
  usuariosController.reenviarInvitacion,
);

usuariosRouter.post(
  '/:id/restablecer-contrasena',
  authorize('usuarios', 'escritura'),
  validate({ params: usuarioIdParams, body: restablecerContrasenaBody }),
  usuariosController.restablecerContrasena,
);

usuariosRouter.get(
  '/:id/contrasena',
  authorize('usuarios', 'lectura'),
  validate({ params: usuarioIdParams }),
  usuariosController.verContrasena,
);
