/**
 * Servicio del ABM de roles.
 *
 * Es el modulo con mas poder del sistema: quien edita una matriz de permisos
 * puede convertir cualquier cuenta en una cuenta con acceso total. Los tres
 * controles que viven aqui son, en orden de importancia:
 *
 *   A.8.2  auto-bloqueo: nadie puede dejarse a si mismo sin la capacidad de
 *          administrar accesos, porque eso solo se arregla con SQL a mano.
 *   A.8.2  escalada de privilegio: nadie puede conceder a un rol un permiso
 *          que el mismo no tiene.
 *   A.5.18 cada cambio queda auditado con la matriz antes y despues.
 */
import { withTransaction } from '../config/db.js';
import {
  rolesRepository,
  type PermisoEfectivo,
  type RolDetalle,
} from '../repositories/roles.repository.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

/** El permiso sin el cual nadie puede volver a entrar a esta pantalla. */
const MODULO_LLAVE = 'usuarios';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

/** Diferencias entre dos matrices, para el registro de auditoria. */
function diferencias(
  antes: PermisoEfectivo[],
  despues: PermisoEfectivo[],
): { modulo: string; desde: string; hacia: string }[] {
  const previo = new Map(antes.map((p) => [p.modulo, p]));
  const marca = (p: { lectura: boolean; escritura: boolean } | undefined): string =>
    p ? `${p.lectura ? 'r' : '-'}${p.escritura ? 'w' : '-'}` : '--';

  return despues.flatMap((d) => {
    const a = previo.get(d.modulo);
    const desde = marca(a);
    const hacia = marca(d);
    return desde === hacia ? [] : [{ modulo: d.modulo, desde, hacia }];
  });
}

export const rolesService = {
  async listar(): Promise<{ items: RolDetalle[] }> {
    return { items: await rolesRepository.listar() };
  },

  async obtener(idRol: string): Promise<RolDetalle> {
    const rol = await rolesRepository.obtenerPorId(idRol);
    if (!rol) throw new NotFoundError('Rol no encontrado');
    return rol;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: { nombre: string; descripcion: string; permisos: PermisoEfectivo[] },
    contexto: Contexto,
  ): Promise<{ idRol: string }> {
    await this.validarModulos(entrada.permisos);
    this.rechazarEscalada(actor, entrada.permisos, contexto);

    if (await rolesRepository.nombreTomado(entrada.nombre)) {
      throw new ConflictError(`Ya existe un rol con el nombre "${entrada.nombre}"`);
    }

    const idRol = await withTransaction(async (cliente) => {
      const id = await rolesRepository.crear(cliente, {
        nombre: entrada.nombre,
        descripcion: entrada.descripcion,
      });
      await rolesRepository.reemplazarMatriz(cliente, id, entrada.permisos);
      return id;
    });

    auditar({
      accion: 'rol.creado',
      idUsuario: actor.idUsuario,
      entidad: 'roles',
      idEntidad: idRol,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        /* El email del actor ademas del id: el id sobrevive al borrado de la
           cuenta pero no dice nada, y el email puede cambiar de dueno. */
        actorEmail: actor.email,
        nombre: entrada.nombre,
        matriz: diferencias([], entrada.permisos),
      },
    });

    return { idRol };
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idRol: string,
    entrada: {
      descripcion?: string | undefined;
      permisos?: PermisoEfectivo[] | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<RolDetalle> {
    const antes = await rolesRepository.obtenerPorId(idRol);
    if (!antes) throw new NotFoundError('Rol no encontrado');

    if (entrada.permisos !== undefined) {
      await this.validarModulos(entrada.permisos);
      this.rechazarEscalada(actor, entrada.permisos, contexto);
      await this.rechazarAutoBloqueo(actor, idRol, entrada.permisos, antes, contexto);
    }

    const aplicado = await withTransaction(async (cliente) => {
      const ok = await rolesRepository.actualizar(cliente, idRol, {
        descripcion: entrada.descripcion,
        fechaActualizacionEsperada: entrada.fechaActualizacion,
      });
      if (!ok) return false;

      if (entrada.permisos !== undefined) {
        await rolesRepository.reemplazarMatriz(cliente, idRol, entrada.permisos);
      }
      return true;
    });

    if (!aplicado) {
      /* El rol existe (se leyo arriba) y no se actualizo ninguna fila: la
         unica causa posible es el testigo de concurrencia desactualizado. */
      throw new ConflictError(
        'El rol fue modificado por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(idRol);

    auditar({
      accion: 'rol.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'roles',
      idEntidad: idRol,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        actorEmail: actor.email,
        nombre: antes.nombre,
        ...(entrada.descripcion !== undefined
          ? { descripcionDesde: antes.descripcion, descripcionHacia: despues.descripcion }
          : {}),
        ...(entrada.permisos !== undefined
          ? { matriz: diferencias(antes.permisos, despues.permisos) }
          : {}),
      },
    });

    return despues;
  },

  async eliminar(
    actor: UsuarioAutenticado,
    idRol: string,
    contexto: Contexto,
  ): Promise<void> {
    const rol = await rolesRepository.obtenerPorId(idRol);
    if (!rol) throw new NotFoundError('Rol no encontrado');

    /* Los dos impedimentos van con 409 y no 403: no dependen de quien pide,
       estan prohibidos para todo el mundo por el estado del recurso. Y los
       dos necesitan explicarse con un texto propio, que es algo que solo
       CONFLICTO puede hacer (el panel descarta el mensaje de los 403). */
    if (rol.esDelSistema) {
      throw new ConflictError(
        `El rol "${rol.nombre}" es del sistema y no se puede borrar. Sus permisos si se pueden editar.`,
      );
    }

    if (rol.cantidadUsuarios > 0) {
      const plural = rol.cantidadUsuarios === 1 ? 'usuario' : 'usuarios';
      throw new ConflictError(
        `El rol "${rol.nombre}" tiene ${rol.cantidadUsuarios} ${plural} asignado${
          rol.cantidadUsuarios === 1 ? '' : 's'
        }. Reasignalos antes de borrarlo.`,
      );
    }

    await rolesRepository.eliminar(idRol);

    auditar({
      accion: 'rol.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'roles',
      idEntidad: idRol,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      /* Se guarda el nombre y la matriz que tenia: con borrado fisico, el
         asiento de auditoria es lo unico que queda del rol. */
      metadatos: {
        actorEmail: actor.email,
        nombre: rol.nombre,
        matrizAlBorrar: rol.permisos.filter((p) => p.lectura || p.escritura),
      },
    });
  },

  // -------------------------------------------------------------------------

  /** Los modulos de la matriz tienen que existir y estar activos. */
  async validarModulos(permisos: PermisoEfectivo[]): Promise<void> {
    const validos = await rolesRepository.modulosValidos();
    const invalidos = permisos
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => !validos.includes(p.modulo));

    if (invalidos.length > 0) {
      throw new BadRequestError(
        'Hay modulos que no existen',
        invalidos.map(({ p, i }) => ({
          campo: `permisos.${i}.modulo`,
          codigo: 'valor_no_permitido' as const,
          problema: `el modulo "${p.modulo}" no existe o esta inactivo`,
          opciones: validos,
        })),
      );
    }
  },

  /**
   * Nadie puede conceder a un rol un permiso que el mismo no tiene.
   *
   * Sin esto, cualquiera con `usuarios:escritura` puede crear un rol con los
   * siete modulos en escritura y asignarselo: escalada de privilegio total en
   * dos llamadas legitimas. Para un administrador, que ya tiene todo, esta
   * comprobacion no cambia nada; para un rol intermedio que administra
   * usuarios sin tener el circuito comercial, es el limite.
   *
   * DECISION TOMADA POR EL BACKEND, revertible en un solo lugar: si se decide
   * que un administrador de usuarios deba poder conceder lo que no tiene,
   * se borra esta funcion y sus dos llamadas.
   */
  rechazarEscalada(
    actor: UsuarioAutenticado,
    permisos: PermisoEfectivo[],
    contexto: Contexto,
  ): void {
    /* Map<string> y no Map<Modulo>: los modulos de la matriz que llega son
       strings validados contra la tabla `modulos`, no el union del codigo. */
    const propio = new Map<string, { lectura: boolean; escritura: boolean }>(
      actor.permisos.map((p) => [p.modulo as string, p]),
    );

    const excedidos = permisos.filter((p) => {
      const mio = propio.get(p.modulo);
      return (p.lectura && !mio?.lectura) || (p.escritura && !mio?.escritura);
    });

    if (excedidos.length === 0) return;

    auditar({
      accion: 'permiso.denegado',
      idUsuario: actor.idUsuario,
      entidad: 'roles',
      resultado: 'fallo',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        motivo: 'intento de conceder permisos que el actor no tiene',
        modulos: excedidos.map((p) => p.modulo),
      },
    });

    throw new ForbiddenError(
      'No podes conceder permisos que vos mismo no tenes',
      excedidos.map((p) => ({
        campo: `permisos.${permisos.indexOf(p)}.${p.escritura ? 'escritura' : 'lectura'}`,
        codigo: 'escalada_privilegio' as const,
        problema: `no tenes ese permiso sobre "${p.modulo}"`,
      })),
    );
  },

  /**
   * El cambio no puede dejar a quien lo pide sin `usuarios:escritura`.
   *
   * Se evalua sobre los permisos efectivos RESULTANTES del actor, simulando
   * la matriz propuesta sobre sus demas roles: quitarle `usuarios:escritura`
   * al rol administrador es inofensivo para alguien que tiene otro rol que se
   * lo concede, y rechazarlo ahi seria un falso positivo.
   *
   * NO cubre dejar a OTRO administrador sin acceso, ni que el ultimo
   * administrador quede bloqueado por un cambio que al actor no lo afecta.
   * Una guarda global ("siempre al menos un usuario activo con
   * usuarios:escritura") seria mas fuerte; esta es el minimo y es lo que el
   * panel puede anticipar.
   */
  async rechazarAutoBloqueo(
    actor: UsuarioAutenticado,
    idRol: string,
    propuesta: PermisoEfectivo[],
    antes: RolDetalle,
    contexto: Contexto,
  ): Promise<void> {
    /* Si el actor no tiene este rol asignado, el cambio no puede afectarlo. */
    if (!actor.roles.includes(antes.nombre)) return;

    const resultante = await rolesRepository.permisosEfectivosSimulando(
      actor.idUsuario,
      idRol,
      propuesta,
    );

    const llave = resultante.find((p) => p.modulo === MODULO_LLAVE);
    if (llave?.escritura) return;

    auditar({
      accion: 'permiso.denegado',
      idUsuario: actor.idUsuario,
      entidad: 'roles',
      idEntidad: idRol,
      resultado: 'fallo',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        motivo: 'el cambio dejaria al actor sin usuarios:escritura',
        rol: antes.nombre,
      },
    });

    throw new ForbiddenError(
      'Ese cambio te dejaria sin acceso a la administracion de usuarios, y nadie podria devolvertelo.',
      [
        {
          campo: 'permisos',
          codigo: 'auto_bloqueo' as const,
          problema: 'el cambio te quitaria usuarios:escritura',
        },
      ],
    );
  },
};
