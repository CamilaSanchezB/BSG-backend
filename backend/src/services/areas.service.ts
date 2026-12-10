/**
 * Servicio del catalogo de areas.
 */
import { areasRepository, type Area } from '../repositories/areas.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

export const areasService = {
  async listar(soloActivas: boolean): Promise<{ items: Area[] }> {
    return { items: await areasRepository.listar(soloActivas) };
  },

  async obtener(idArea: string): Promise<Area> {
    const area = await areasRepository.obtenerPorId(idArea);
    if (!area) throw new NotFoundError('Area no encontrada');
    return area;
  },

  /** Valida que el area exista y este activa; se usa al asignar a tickets y usuarios. */
  async validarActiva(idArea: string, campo: string): Promise<Area> {
    const area = await areasRepository.obtenerPorId(idArea);
    if (!area) {
      throw new BadRequestError('El area indicada no existe', [
        { campo, codigo: 'invalido', problema: 'el area no existe' },
      ]);
    }
    if (!area.activo) {
      throw new BadRequestError('El area indicada esta dada de baja', [
        { campo, codigo: 'invalido', problema: 'el area esta inactiva' },
      ]);
    }
    return area;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: { nombre: string; descripcion?: string | null | undefined; orden: number },
    contexto: Contexto,
  ): Promise<{ idArea: string }> {
    if (await areasRepository.nombreTomado(entrada.nombre)) {
      throw new ConflictError(`Ya existe un area con el nombre "${entrada.nombre}"`);
    }

    const idArea = await areasRepository.crear({
      nombre: entrada.nombre,
      descripcion: entrada.descripcion ?? null,
      orden: entrada.orden,
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'areas',
      idEntidad: idArea,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: entrada.nombre },
    });

    return { idArea };
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idArea: string,
    entrada: {
      nombre?: string | undefined;
      descripcion?: string | null | undefined;
      orden?: number | undefined;
      activo?: boolean | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<Area> {
    const antes = await areasRepository.obtenerPorId(idArea);
    if (!antes) throw new NotFoundError('Area no encontrada');

    if (
      entrada.nombre !== undefined &&
      entrada.nombre.toLowerCase() !== antes.nombre.toLowerCase()
    ) {
      if (await areasRepository.nombreTomado(entrada.nombre, idArea)) {
        throw new ConflictError(`Ya existe un area con el nombre "${entrada.nombre}"`);
      }
    }

    const aplicado = await areasRepository.actualizar(idArea, {
      nombre: entrada.nombre,
      descripcion: entrada.descripcion,
      orden: entrada.orden,
      activo: entrada.activo,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'El area fue modificada por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(idArea);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'areas',
      idEntidad: idArea,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombreDesde: antes.nombre, nombreHacia: despues.nombre },
    });

    return despues;
  },

  async eliminar(
    actor: UsuarioAutenticado,
    idArea: string,
    contexto: Contexto,
  ): Promise<void> {
    const area = await areasRepository.obtenerPorId(idArea);
    if (!area) throw new NotFoundError('Area no encontrada');

    if (area.cantidadTickets > 0 || area.cantidadUsuarios > 0) {
      throw new ConflictError(
        'No se puede borrar el area porque esta en uso por tickets o usuarios. Podes desactivarla para dejar de ofrecerla.',
      );
    }

    await areasRepository.eliminar(idArea);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'areas',
      idEntidad: idArea,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: area.nombre },
    });
  },
};
