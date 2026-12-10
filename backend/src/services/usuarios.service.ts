/**
 * Servicio de administracion de usuarios.
 *
 * Controles ISO 27001 que viven aqui:
 *   A.5.17 el alta no acepta contrasenas; la credencial la define el titular
 *          canjeando un token de un solo uso.
 *   A.5.18 revision de derechos de acceso: los roles se reemplazan en bloque
 *          y cada cambio queda auditado con el antes y el despues.
 *   A.8.2  accesos privilegiados: nadie puede quitarse a si mismo el acceso
 *          ni desactivarse, para que no se pueda dejar el sistema sin
 *          administrador por accidente.
 */
import { randomBytes, createHash } from 'node:crypto';

import { withTransaction } from '../config/db.js';
import {
  usuariosAdminRepository,
  usuariosRepository,
  type RolCatalogo,
  type UsuarioDetalle,
  type UsuarioListado,
} from '../repositories/usuarios.repository.js';
import { invitacionesRepository } from '../repositories/invitaciones.repository.js';
import { areasService } from './areas.service.js';
import { authService, CENTINELA_SIN_CREDENCIAL } from './auth.service.js';
import { correoService } from './correo.service.js';
import { env } from '../config/env.js';
import { cifrarContrasena, descifrarContrasena } from '../utils/cifrado-contrasena.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

/** El rol que concede administracion de usuarios. */
const MODULO_USUARIOS = 'usuarios';

/** Rol privilegiado con acceso exclusivo a la visualizacion de contrasenas. */
export const ROL_SUPERUSUARIO = 'superusuario';

export interface Invitacion {
  /** El token en claro. Se devuelve UNA sola vez y no se guarda. */
  token: string;
  fechaExpiracion: string;
  /** Ruta relativa que el panel compone con su propio origen. */
  rutaCanje: string;
}

export interface UsuarioCreado {
  idUsuario: string;
  invitacion: Invitacion | null;
  correoEnviado: boolean;
}

export interface ResultadoRestablecimiento {
  modo: 'invitacion' | 'manual';
  invitacion: Invitacion | null;
  correoEnviado: boolean;
}

export interface ContrasenaUsuarioRespuesta {
  disponible: boolean;
  contrasena: string | null;
  motivo?: string;
}

export interface UsuarioDetalleConInvitacion extends UsuarioDetalle {
  invitacion: { pendiente: boolean; fechaExpiracion: string | null; fechaUso: string | null };
}

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

function paginar(pagina: number, porPagina: number, total: number) {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

/**
 * Token de invitacion: 32 bytes de aleatoriedad criptografica en base64url.
 * Se devuelve el token en claro y su SHA-256; solo el hash se guarda.
 */
function nuevoToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

function hashDeToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const usuariosService = {
  async listar(entrada: {
    pagina: number;
    porPagina: number;
    busqueda?: string | undefined;
    activo?: boolean | undefined;
    esAgente?: boolean | undefined;
    rol?: string | undefined;
    idCliente?: string | undefined;
  }): Promise<{
    items: UsuarioListado[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { total, items } = await usuariosAdminRepository.listar({
      busqueda: entrada.busqueda,
      activo: entrada.activo,
      esAgente: entrada.esAgente,
      rol: entrada.rol,
      idCliente: entrada.idCliente,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return { items, paginacion: paginar(entrada.pagina, entrada.porPagina, total) };
  },

  async obtener(idUsuario: string): Promise<UsuarioDetalleConInvitacion> {
    const usuario = await usuariosAdminRepository.obtenerPorId(idUsuario);
    if (!usuario) throw new NotFoundError('Usuario no encontrado');

    return { ...usuario, invitacion: await invitacionesRepository.estadoDe(idUsuario) };
  },

  async catalogoRoles(): Promise<RolCatalogo[]> {
    return usuariosAdminRepository.catalogoRoles();
  },

  /**
   * Alta de usuario.
   *
   * Por defecto (sin `contrasena`) crea la cuenta con un centinela, emite una
   * invitacion de un solo uso y la envia por correo si SMTP esta configurado.
   * Si se recibe `contrasena`, la cuenta queda lista con clave manual y no se
   * envia ningun correo ni se crea invitacion.
   */
  async crear(
    actor: UsuarioAutenticado,
    entrada: {
      email: string;
      nombre: string;
      roles: string[];
      esAgente: boolean;
      idClientes: string[];
      idAreaPredeterminada?: string | null | undefined;
      contrasena?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<UsuarioCreado> {
    if (await usuariosAdminRepository.emailTomado(entrada.email)) {
      throw new ConflictError('Ya existe un usuario con ese email');
    }

    await this.validarRoles(entrada.roles);
    this.validarAsignacionSuperusuario(actor, [], entrada.roles);
    await this.validarClientes(entrada.idClientes);

    const idAreaPredeterminada = entrada.idAreaPredeterminada ?? null;
    if (idAreaPredeterminada !== null) {
      if (entrada.esAgente) {
        throw new BadRequestError('Un agente interno no tiene area predeterminada');
      }
      await areasService.validarActiva(idAreaPredeterminada, 'idAreaPredeterminada');
    }

    if (entrada.contrasena !== undefined) {
      const contrasenaHash = await authService.hashearContrasena(entrada.contrasena);
      const contrasenaCifrada = cifrarContrasena(entrada.contrasena);

      const idUsuario = await withTransaction((cliente) =>
        usuariosAdminRepository.crear(cliente, {
          email: entrada.email,
          nombre: entrada.nombre,
          contrasenaHash,
          contrasenaCifrada,
          roles: entrada.roles,
          esAgente: entrada.esAgente,
          idClientes: entrada.idClientes,
          idAreaPredeterminada,
        }),
      );

      auditar({
        accion: 'usuario.creado',
        idUsuario: actor.idUsuario,
        entidad: 'usuarios',
        idEntidad: idUsuario,
        resultado: 'exito',
        ip: contexto.ip,
        requestId: contexto.requestId,
        metadatos: {
          email: entrada.email,
          roles: entrada.roles,
          esAgente: entrada.esAgente,
          clientes: entrada.idClientes.length,
          modoCredencial: 'manual',
        },
      });

      return {
        idUsuario,
        invitacion: null,
        correoEnviado: false,
      };
    }

    const { token, tokenHash } = nuevoToken();

    /* Todo en una transaccion: un usuario creado sin su invitacion seria una
       cuenta inutilizable que nadie puede activar, y habria que borrarla a
       mano. */
    const resultado = await withTransaction(async (cliente) => {
      const idUsuario = await usuariosAdminRepository.crear(cliente, {
        email: entrada.email,
        nombre: entrada.nombre,
        contrasenaHash: CENTINELA_SIN_CREDENCIAL,
        contrasenaCifrada: null,
        roles: entrada.roles,
        esAgente: entrada.esAgente,
        idClientes: entrada.idClientes,
        idAreaPredeterminada,
      });

      const invitacion = await invitacionesRepository.crear(cliente, {
        idUsuario,
        tokenHash,
        horasValidez: env.INVITACION_HORAS_VALIDEZ,
        idEmisor: actor.idUsuario,
      });

      return { idUsuario, fechaExpiracion: invitacion.fechaExpiracion };
    });

    const rutaCanje = `/definir-contrasena?token=${encodeURIComponent(token)}`;
    const envio = await correoService.enviarInvitacion({
      para: entrada.email,
      nombre: entrada.nombre,
      rutaCanje,
      fechaExpiracion: resultado.fechaExpiracion,
      esRestablecimiento: false,
    });

    auditar({
      accion: 'usuario.creado',
      idUsuario: actor.idUsuario,
      entidad: 'usuarios',
      idEntidad: resultado.idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      /* El email y los roles si van al log: son el objeto de la auditoria de
         accesos. El token NO, nunca. */
      metadatos: {
        email: entrada.email,
        roles: entrada.roles,
        esAgente: entrada.esAgente,
        clientes: entrada.idClientes.length,
        modoCredencial: 'invitacion',
        correoEnviado: envio.enviado,
      },
    });

    return {
      idUsuario: resultado.idUsuario,
      invitacion: {
        token,
        fechaExpiracion: resultado.fechaExpiracion,
        rutaCanje,
      },
      correoEnviado: envio.enviado,
    };
  },

  /** Reemite la invitacion, invalidando la anterior. */
  async reenviarInvitacion(
    actor: UsuarioAutenticado,
    idUsuario: string,
    contexto: Contexto,
  ): Promise<{ invitacion: Invitacion; correoEnviado: boolean }> {
    const usuario = await usuariosAdminRepository.obtenerPorId(idUsuario);
    if (!usuario) throw new NotFoundError('Usuario no encontrado');

    if (usuario.tieneContrasena) {
      throw new ConflictError(
        'El usuario ya definio su contrasena; usa el restablecimiento de contrasena',
      );
    }

    const { token, tokenHash } = nuevoToken();

    const invitacion = await withTransaction((cliente) =>
      invitacionesRepository.crear(cliente, {
        idUsuario,
        tokenHash,
        horasValidez: env.INVITACION_HORAS_VALIDEZ,
        idEmisor: actor.idUsuario,
      }),
    );

    const rutaCanje = `/definir-contrasena?token=${encodeURIComponent(token)}`;
    const envio = await correoService.enviarInvitacion({
      para: usuario.email,
      nombre: usuario.nombre,
      rutaCanje,
      fechaExpiracion: invitacion.fechaExpiracion,
      esRestablecimiento: false,
    });

    auditar({
      accion: 'password.reseteada',
      idUsuario: actor.idUsuario,
      entidad: 'usuarios',
      idEntidad: idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        motivo: 'reenvio de invitacion',
        email: usuario.email,
        correoEnviado: envio.enviado,
      },
    });

    return {
      invitacion: {
        token,
        fechaExpiracion: invitacion.fechaExpiracion,
        rutaCanje,
      },
      correoEnviado: envio.enviado,
    };
  },

  /**
   * Restablece la contrasena de un usuario:
   * - `modo: 'manual'`: define la nueva contrasena directamente sin enviar correo.
   * - `modo: 'invitacion'`: genera un enlace de un solo uso y lo envia por correo (si SMTP esta configurado).
   */
  async restablecerContrasena(
    actor: UsuarioAutenticado,
    idUsuario: string,
    entrada: { modo: 'invitacion' | 'manual'; contrasena?: string | undefined },
    contexto: Contexto,
  ): Promise<ResultadoRestablecimiento> {
    const usuario = await usuariosAdminRepository.obtenerPorId(idUsuario);
    if (!usuario) throw new NotFoundError('Usuario no encontrado');

    if (entrada.modo === 'manual') {
      if (!entrada.contrasena) {
        throw new BadRequestError('Debe indicar la nueva contrasena');
      }

      const contrasenaHash = await authService.hashearContrasena(entrada.contrasena);
      const contrasenaCifrada = cifrarContrasena(entrada.contrasena);

      await withTransaction(async (cliente) => {
        await usuariosAdminRepository.actualizarContrasena(cliente, idUsuario, {
          contrasenaHash,
          contrasenaCifrada,
        });
        await invitacionesRepository.invalidarPendientes(cliente, idUsuario);
      });

      auditar({
        accion: 'password.reseteada',
        idUsuario: actor.idUsuario,
        entidad: 'usuarios',
        idEntidad: idUsuario,
        resultado: 'exito',
        ip: contexto.ip,
        requestId: contexto.requestId,
        metadatos: { motivo: 'restablecimiento manual', email: usuario.email },
      });

      return {
        modo: 'manual',
        invitacion: null,
        correoEnviado: false,
      };
    }

    const { token, tokenHash } = nuevoToken();

    const invitacion = await withTransaction((cliente) =>
      invitacionesRepository.crear(cliente, {
        idUsuario,
        tokenHash,
        horasValidez: env.INVITACION_HORAS_VALIDEZ,
        idEmisor: actor.idUsuario,
      }),
    );

    const rutaCanje = `/definir-contrasena?token=${encodeURIComponent(token)}`;
    const envio = await correoService.enviarInvitacion({
      para: usuario.email,
      nombre: usuario.nombre,
      rutaCanje,
      fechaExpiracion: invitacion.fechaExpiracion,
      esRestablecimiento: true,
    });

    auditar({
      accion: 'password.reseteada',
      idUsuario: actor.idUsuario,
      entidad: 'usuarios',
      idEntidad: idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        motivo: 'enlace de restablecimiento',
        email: usuario.email,
        correoEnviado: envio.enviado,
      },
    });

    return {
      modo: 'invitacion',
      invitacion: {
        token,
        fechaExpiracion: invitacion.fechaExpiracion,
        rutaCanje,
      },
      correoEnviado: envio.enviado,
    };
  },

  /**
   * Devuelve la contrasena descifrada de un usuario.
   * Operacion reservada exclusivamente al rol `superusuario` y siempre auditada.
   */
  async verContrasena(
    actor: UsuarioAutenticado,
    idUsuario: string,
    contexto: Contexto,
  ): Promise<ContrasenaUsuarioRespuesta> {
    if (!actor.roles.includes(ROL_SUPERUSUARIO)) {
      auditar({
        accion: 'permiso.denegado',
        idUsuario: actor.idUsuario,
        entidad: 'usuarios',
        idEntidad: idUsuario,
        resultado: 'fallo',
        ip: contexto.ip,
        requestId: contexto.requestId,
        metadatos: { motivo: 'intento de visualizar contrasena sin rol superusuario' },
      });
      throw new ForbiddenError('Solo un superusuario puede visualizar contrasenas');
    }

    const registro = await usuariosAdminRepository.obtenerContrasenaCifrada(idUsuario);
    if (!registro) throw new NotFoundError('Usuario no encontrado');

    auditar({
      accion: 'password.visualizada',
      idUsuario: actor.idUsuario,
      entidad: 'usuarios',
      idEntidad: idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        email: registro.email,
        disponible: Boolean(registro.contrasenaCifrada),
      },
    });

    if (!registro.tieneContrasena) {
      return {
        disponible: false,
        contrasena: null,
        motivo: 'El usuario todavia no definio su contrasena.',
      };
    }

    if (!registro.contrasenaCifrada) {
      return {
        disponible: false,
        contrasena: null,
        motivo:
          'Esta contrasena se definio antes de habilitar la visualizacion. Restablecela para poder verla.',
      };
    }

    return {
      disponible: true,
      contrasena: descifrarContrasena(registro.contrasenaCifrada),
    };
  },

  /**
   * Edicion parcial.
   *
   * Protecciones contra auto-bloqueo (A.8.2): nadie puede desactivarse a si
   * mismo ni quitarse su propio acceso a la administracion de usuarios. Sin
   * esto, un administrador distraido deja el sistema sin nadie que pueda
   * administrar accesos, y eso solo se arregla con SQL a mano.
   */
  async actualizar(
    actor: UsuarioAutenticado,
    idUsuario: string,
    entrada: {
      nombre?: string | undefined;
      activo?: boolean | undefined;
      roles?: string[] | undefined;
      esAgente?: boolean | undefined;
      idClientes?: string[] | undefined;
      idAreaPredeterminada?: string | null | undefined;
    },
    contexto: Contexto,
  ): Promise<UsuarioDetalleConInvitacion> {
    const antes = await usuariosAdminRepository.obtenerPorId(idUsuario);
    if (!antes) throw new NotFoundError('Usuario no encontrado');

    const esSiMismo = idUsuario === actor.idUsuario;

    if (esSiMismo && entrada.activo === false) {
      throw new ForbiddenError('No podes desactivar tu propio usuario');
    }

    if (entrada.roles !== undefined) {
      await this.validarRoles(entrada.roles);
      this.validarAsignacionSuperusuario(actor, antes.roles, entrada.roles);
    }

    if (esSiMismo && entrada.roles !== undefined) {
      const seguiraAdministrando = await this.rolesConcedenUsuarios(entrada.roles);
      if (!seguiraAdministrando) {
        throw new ForbiddenError(
          'No podes quitarte a vos mismo el acceso a la administracion de usuarios',
        );
      }
    }

    if (entrada.idClientes !== undefined) {
      await this.validarClientes(entrada.idClientes);
    }

    /* Coherencia: un agente interno no se habilita sobre clientes, y un
       usuario que no es agente necesita al menos un cliente. Se evalua sobre
       el estado RESULTANTE, no sobre lo que vino en el cuerpo. */
    const esAgenteFinal = entrada.esAgente ?? antes.esAgente;
    const clientesFinal =
      entrada.idClientes ?? antes.clientes.map((c) => c.idCliente);

    if (esAgenteFinal && clientesFinal.length > 0) {
      throw new BadRequestError('Un agente interno no se habilita sobre clientes');
    }
    if (!esAgenteFinal && clientesFinal.length === 0) {
      throw new BadRequestError(
        'Un usuario que no es agente interno tiene que estar habilitado sobre al menos un cliente',
      );
    }

    if (esAgenteFinal && entrada.idAreaPredeterminada != null) {
      throw new BadRequestError('Un agente interno no tiene area predeterminada');
    }
    if (entrada.idAreaPredeterminada != null) {
      await areasService.validarActiva(entrada.idAreaPredeterminada, 'idAreaPredeterminada');
    }

    /* Si el usuario pasa a agente interno, se limpia el area predeterminada. */
    const idAreaFinal =
      esAgenteFinal && antes.areaPredeterminada !== null
        ? null
        : entrada.idAreaPredeterminada;

    await withTransaction(async (cliente) => {
      await usuariosAdminRepository.actualizarDatos(cliente, idUsuario, {
        nombre: entrada.nombre,
        activo: entrada.activo,
        idAreaPredeterminada: idAreaFinal,
      });
      if (entrada.roles !== undefined) {
        await usuariosAdminRepository.reemplazarRoles(cliente, idUsuario, entrada.roles);
      }
      if (entrada.esAgente !== undefined) {
        await usuariosAdminRepository.reemplazarAgente(cliente, idUsuario, entrada.esAgente);
      }
      if (entrada.idClientes !== undefined) {
        await usuariosAdminRepository.reemplazarClientes(
          cliente,
          idUsuario,
          entrada.idClientes,
        );
      }
    });

    const despues = await this.obtener(idUsuario);

    /* Se auditan los roles ANTES y DESPUES: es la evidencia que pide una
       revision de derechos de acceso (A.5.18). "Se modifico el usuario X" no
       sirve; hace falta saber que privilegio cambio. */
    auditar({
      accion: entrada.activo === false ? 'usuario.desactivado' : 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'usuarios',
      idEntidad: idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        email: antes.email,
        ...(entrada.roles !== undefined
          ? { rolesDesde: antes.roles, rolesHacia: despues.roles }
          : {}),
        ...(entrada.activo !== undefined
          ? { activoDesde: antes.activo, activoHacia: despues.activo }
          : {}),
        ...(entrada.esAgente !== undefined
          ? { esAgenteDesde: antes.esAgente, esAgenteHacia: despues.esAgente }
          : {}),
      },
    });

    return despues;
  },

  // -------------------------------------------------------------------------
  // Canje de la invitacion y restablecimiento publico (todavia no hay sesion)
  // -------------------------------------------------------------------------

  /**
   * Solicitud publica de restablecimiento de contrasena desde /ingreso.
   *
   * Respuesta uniforme (A.8.5): nunca revela si el email existe o si la cuenta
   * esta desactivada. Si existe y esta activa, emite un token de un solo uso y
   * envia el enlace por correo SMTP.
   */
  async solicitarRestablecimientoPublico(
    email: string,
    contexto: Contexto & { userAgent?: string | undefined },
  ): Promise<void> {
    const usuario = await usuariosRepository.buscarPorEmail(email);

    if (!usuario || !usuario.activo) {
      auditar({
        accion: 'password.reseteada',
        idUsuario: usuario?.idUsuario ?? null,
        entidad: 'usuarios',
        ...(usuario ? { idEntidad: usuario.idUsuario } : {}),
        resultado: 'fallo',
        ip: contexto.ip,
        userAgent: contexto.userAgent,
        requestId: contexto.requestId,
        metadatos: {
          motivo: usuario
            ? 'solicitud publica para usuario desactivado'
            : 'solicitud publica para email inexistente',
        },
      });
      return;
    }

    const { token, tokenHash } = nuevoToken();

    const invitacion = await withTransaction((cliente) =>
      invitacionesRepository.crear(cliente, {
        idUsuario: usuario.idUsuario,
        tokenHash,
        horasValidez: env.INVITACION_HORAS_VALIDEZ,
        idEmisor: null,
      }),
    );

    const rutaCanje = `/definir-contrasena?token=${encodeURIComponent(token)}`;
    const envio = await correoService.enviarInvitacion({
      para: usuario.email,
      nombre: usuario.nombre,
      rutaCanje,
      fechaExpiracion: invitacion.fechaExpiracion,
      esRestablecimiento: true,
    });

    auditar({
      accion: 'password.reseteada',
      idUsuario: usuario.idUsuario,
      entidad: 'usuarios',
      idEntidad: usuario.idUsuario,
      resultado: envio.enviado ? 'exito' : 'fallo',
      ip: contexto.ip,
      userAgent: contexto.userAgent,
      requestId: contexto.requestId,
      metadatos: {
        motivo: 'solicitud publica de restablecimiento',
        email: usuario.email,
        correoEnviado: envio.enviado,
      },
    });
  },

  /**
   * Comprueba si un token sirve, para que el panel no le pida al usuario una
   * contrasena que no va a poder guardar.
   *
   * No revela a quien pertenece el token ni su email: solo si es canjeable.
   */
  async validarInvitacion(token: string): Promise<{ valida: boolean }> {
    const invitacion = await invitacionesRepository.buscarVigente(hashDeToken(token));
    return { valida: invitacion !== null };
  },

  async canjearInvitacion(
    token: string,
    contrasena: string,
    contexto: Contexto & { userAgent?: string | undefined },
  ): Promise<void> {
    const invitacion = await invitacionesRepository.buscarVigente(hashDeToken(token));

    if (!invitacion) {
      auditar({
        accion: 'login.fallido',
        idUsuario: null,
        resultado: 'fallo',
        ip: contexto.ip,
        userAgent: contexto.userAgent,
        requestId: contexto.requestId,
        metadatos: { motivo: 'token de invitacion invalido, usado o vencido' },
      });
      /* 401 y no 404: no se confirma si el token existio alguna vez. */
      throw new UnauthorizedError('La invitacion no es valida o ya vencio');
    }

    const contrasenaHash = await authService.hashearContrasena(contrasena);
    const contrasenaCifrada = cifrarContrasena(contrasena);

    const canjeada = await withTransaction((cliente) =>
      invitacionesRepository.canjear(cliente, {
        idInvitacion: invitacion.idInvitacion,
        idUsuario: invitacion.idUsuario,
        contrasenaHash,
        contrasenaCifrada,
      }),
    );

    if (!canjeada) {
      /* Dos canjes simultaneos con el mismo token: el UPDATE condicional
         deja pasar uno solo. */
      throw new ConflictError('La invitacion ya fue utilizada');
    }

    auditar({
      accion: 'password.cambiada',
      idUsuario: invitacion.idUsuario,
      resultado: 'exito',
      ip: contexto.ip,
      userAgent: contexto.userAgent,
      requestId: contexto.requestId,
      metadatos: { motivo: 'canje de invitacion' },
    });
  },

  // -------------------------------------------------------------------------

  /** Solo un superusuario puede asignar o quitar el rol superusuario. */
  validarAsignacionSuperusuario(
    actor: UsuarioAutenticado,
    rolesAntes: string[],
    rolesDespues: string[],
  ): void {
    const tenia = rolesAntes.includes(ROL_SUPERUSUARIO);
    const tendra = rolesDespues.includes(ROL_SUPERUSUARIO);
    if (tenia !== tendra && !actor.roles.includes(ROL_SUPERUSUARIO)) {
      throw new ForbiddenError('Solo un superusuario puede asignar o quitar el rol superusuario');
    }
  },

  /**
   * Los roles indicados tienen que existir en el catalogo.
   *
   * Se comprueba contra la tabla y no contra un enum del codigo: el ABM de
   * roles permite crear roles nuevos y tienen que poder asignarse sin
   * desplegar el backend.
   */
  async validarRoles(roles: string[]): Promise<void> {
    const catalogo = await usuariosAdminRepository.catalogoRoles();
    const existentes = new Set(catalogo.map((r) => r.nombre));

    const faltantes = roles
      .map((nombre, i) => ({ nombre, i }))
      .filter(({ nombre }) => !existentes.has(nombre));

    if (faltantes.length > 0) {
      throw new BadRequestError(
        'Hay roles que no existen',
        faltantes.map(({ nombre, i }) => ({
          campo: `roles.${i}`,
          codigo: 'valor_no_permitido' as const,
          problema: `el rol "${nombre}" no existe`,
          opciones: catalogo.map((r) => r.nombre),
        })),
      );
    }
  },

  /** true si alguno de esos roles concede escritura sobre `usuarios`. */
  async rolesConcedenUsuarios(roles: string[]): Promise<boolean> {
    await this.validarRoles(roles);
    /* Se consulta el permiso efectivo en la base en lugar de asumir que
       "administrador" es el unico rol que administra usuarios: si manana se
       crea otro rol con ese permiso, esto sigue siendo correcto. */
    return usuariosAdminRepository.algunRolConcede(roles, MODULO_USUARIOS, 'escritura');
  },

  async validarClientes(idClientes: string[]): Promise<void> {
    if (idClientes.length === 0) return;
    const existentes = await usuariosAdminRepository.clientesExistentes(idClientes);
    const faltantes = idClientes.filter((id) => !existentes.includes(id));
    if (faltantes.length > 0) {
      /* `campos` conserva la forma que ya devuelve el middleware de
         validacion, para que el panel use un solo parser de errores. No se
         listan los UUID faltantes: son datos que el cliente ya mando y no
         aportan nada que no pueda deducir. */
      throw new BadRequestError('Hay clientes indicados que no existen', [
        {
          campo: 'idClientes',
          codigo: 'invalido',
          problema: 'hay identificadores que no corresponden a ningun cliente',
        },
      ]);
    }
  },
};
