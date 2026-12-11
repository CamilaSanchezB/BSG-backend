/**
 * Servicio del modulo de control de activos.
 *
 * Orquesta transacciones, vinculacion segura de fotos/logos via `archivosService`,
 * sincronizacion automatica del estado del activo al registrar mantenimientos o
 * imputaciones, y auditoria de cambios.
 */
import { withTransaction } from '../config/db.js';
import {
  activosRepository,
  type ActivoDetalle,
  type ActivoResumen,
  type CategoriaActivo,
  type ConfiguracionQrPartner,
  type ImputacionActivo,
  type MantenimientoActivo,
  type ResumenDashboardActivos,
  type UbicacionActivo,
} from '../repositories/activos.repository.js';
import { archivosService } from './archivos.service.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';
import type {
  ActualizarActivoBody,
  ActualizarCategoriaBody,
  ActualizarMantenimientoBody,
  ActualizarUbicacionBody,
  CrearActivoBody,
  CrearCategoriaBody,
  CrearImputacionBody,
  CrearMantenimientoBody,
  CrearUbicacionBody,
  GuardarConfigQrBody,
  ListarActivosQuery,
  ListarImputacionesQuery,
  ListarMantenimientosQuery,
} from '../schemas/activos.schema.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

function esErrorUnico(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export const activosService = {
  async resumen(actor: UsuarioAutenticado): Promise<ResumenDashboardActivos> {
    return activosRepository.resumen(actor.partnersHabilitados);
  },

  // -------------------------------------------------------------------
  // Categorias
  // -------------------------------------------------------------------
  async listarCategorias(soloActivas?: boolean): Promise<CategoriaActivo[]> {
    return activosRepository.listarCategorias(soloActivas);
  },

  async crearCategoria(
    actor: UsuarioAutenticado,
    datos: CrearCategoriaBody,
    ctx: Contexto,
  ): Promise<CategoriaActivo> {
    try {
      const creada = await activosRepository.crearCategoria(datos);
      auditar({
        accion: 'registro.creado',
        idUsuario: actor.idUsuario,
        entidad: 'categorias_activos',
        idEntidad: creada.idCategoria,
        resultado: 'exito',
        ip: ctx.ip,
        requestId: ctx.requestId,
        metadatos: { nombre: creada.nombre, prefijo: creada.prefijo },
      });
      return creada;
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError('Ya existe una categoria de activos con ese nombre');
      }
      throw err;
    }
  },

  async actualizarCategoria(
    actor: UsuarioAutenticado,
    id: string,
    datos: ActualizarCategoriaBody,
    ctx: Contexto,
  ): Promise<CategoriaActivo> {
    try {
      const actualizada = await activosRepository.actualizarCategoria(id, datos);
      if (!actualizada) throw new NotFoundError('Categoria no encontrada');
      auditar({
        accion: 'registro.modificado',
        idUsuario: actor.idUsuario,
        entidad: 'categorias_activos',
        idEntidad: id,
        resultado: 'exito',
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return actualizada;
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError('Ya existe una categoria de activos con ese nombre');
      }
      throw err;
    }
  },

  // -------------------------------------------------------------------
  // Ubicaciones
  // -------------------------------------------------------------------
  async listarUbicaciones(soloActivas?: boolean): Promise<UbicacionActivo[]> {
    return activosRepository.listarUbicaciones(soloActivas);
  },

  async crearUbicacion(
    actor: UsuarioAutenticado,
    datos: CrearUbicacionBody,
    ctx: Contexto,
  ): Promise<UbicacionActivo> {
    try {
      const creada = await activosRepository.crearUbicacion(datos);
      auditar({
        accion: 'registro.creado',
        idUsuario: actor.idUsuario,
        entidad: 'ubicaciones_activos',
        idEntidad: creada.idUbicacion,
        resultado: 'exito',
        ip: ctx.ip,
        requestId: ctx.requestId,
        metadatos: { nombre: creada.nombre },
      });
      return creada;
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError('Ya existe una ubicacion con ese nombre para ese partner');
      }
      throw err;
    }
  },

  async actualizarUbicacion(
    actor: UsuarioAutenticado,
    id: string,
    datos: ActualizarUbicacionBody,
    ctx: Contexto,
  ): Promise<UbicacionActivo> {
    try {
      const actualizada = await activosRepository.actualizarUbicacion(id, datos);
      if (!actualizada) throw new NotFoundError('Ubicacion no encontrada');
      auditar({
        accion: 'registro.modificado',
        idUsuario: actor.idUsuario,
        entidad: 'ubicaciones_activos',
        idEntidad: id,
        resultado: 'exito',
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return actualizada;
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError('Ya existe una ubicacion con ese nombre para ese partner');
      }
      throw err;
    }
  },

  // -------------------------------------------------------------------
  // Configuracion QR por Partner (y default Basalto)
  // -------------------------------------------------------------------
  async listarConfiguracionesQr(actor: UsuarioAutenticado): Promise<ConfiguracionQrPartner[]> {
    return activosRepository.listarConfiguracionesQr(actor.partnersHabilitados);
  },

  async guardarConfigQr(
    actor: UsuarioAutenticado,
    idPartner: string | null,
    datos: GuardarConfigQrBody,
    ctx: Contexto,
  ): Promise<ConfiguracionQrPartner> {
    const guardada = await withTransaction(async (cliente) => {
      if (datos.idArchivoLogo) {
        await archivosService.prepararParaActivo(cliente, {
          actor,
          idArchivos: [datos.idArchivoLogo],
          carpeta: 'logos-qr',
          idEntidad: idPartner ?? 'basalto-default',
        });
      }
      return activosRepository.guardarConfigQr(cliente, idPartner, datos);
    });

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'configuracion_qr_partners',
      idEntidad: guardada.idConfiguracion,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
      metadatos: { idPartner, modoDefault: datos.modoDefault },
    });

    return guardada;
  },

  async eliminarConfigQrPartner(
    actor: UsuarioAutenticado,
    idPartner: string,
    ctx: Contexto,
  ): Promise<void> {
    const eliminada = await activosRepository.eliminarConfigQrPartner(idPartner);
    if (!eliminada) throw new NotFoundError('Configuracion QR del partner no encontrada');
    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'configuracion_qr_partners',
      idEntidad: idPartner,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
  },

  // -------------------------------------------------------------------
  // Activos (ABM)
  // -------------------------------------------------------------------
  async siguienteCodigo(idCategoria?: string): Promise<{ codigo: string }> {
    const codigo = await activosRepository.siguienteCodigo(idCategoria);
    return { codigo };
  },

  async listarActivos(
    actor: UsuarioAutenticado,
    q: ListarActivosQuery,
  ): Promise<{
    items: ActivoResumen[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { items, total } = await activosRepository.listarActivos({
      partnersHabilitados: actor.partnersHabilitados,
      busqueda: q.busqueda,
      estado: q.estado,
      idCategoria: q.idCategoria,
      idUbicacion: q.idUbicacion,
      idPartner: q.idPartner,
      idResponsable: q.idResponsable,
      idCuenta: q.idCuenta,
      soloActivos: q.soloActivos,
      limite: q.porPagina,
      desplazamiento: (q.pagina - 1) * q.porPagina,
    });

    return {
      items,
      paginacion: {
        pagina: q.pagina,
        porPagina: q.porPagina,
        total,
        totalPaginas: Math.max(1, Math.ceil(total / q.porPagina)),
      },
    };
  },

  async obtenerActivo(actor: UsuarioAutenticado, idActivo: string): Promise<ActivoDetalle> {
    const activo = await activosRepository.obtenerActivo(idActivo, actor.partnersHabilitados);
    if (!activo) throw new NotFoundError('Activo no encontrado');
    return activo;
  },

  async crearActivo(
    actor: UsuarioAutenticado,
    datos: CrearActivoBody,
    ctx: Contexto,
  ): Promise<ActivoDetalle> {
    const codigo = datos.codigo ?? (await activosRepository.siguienteCodigo(datos.idCategoria ?? undefined));

    let idCreado: string;
    try {
      idCreado = await withTransaction(async (cliente) => {
        const idActivo = await activosRepository.crearActivo(cliente, {
          ...datos,
          codigo,
          creadoPor: actor.idUsuario,
        });

        const archivosAMover: string[] = [];
        if (datos.idArchivoFoto) archivosAMover.push(datos.idArchivoFoto);
        if (datos.idArchivos?.length) {
          for (const id of datos.idArchivos) {
            if (!archivosAMover.includes(id)) archivosAMover.push(id);
          }
        }
        if (datos.idArchivosCompra?.length) {
          for (const id of datos.idArchivosCompra) {
            if (!archivosAMover.includes(id)) archivosAMover.push(id);
          }
        }

        if (archivosAMover.length > 0) {
          await archivosService.prepararParaActivo(cliente, {
            actor,
            idArchivos: archivosAMover,
            carpeta: 'activos',
            idEntidad: idActivo,
          });
        }

        if (datos.idArchivos?.length) {
          await activosRepository.vincularArchivos(
            cliente,
            { tipo: 'activo', idEntidad: idActivo, categoria: 'foto' },
            datos.idArchivos,
          );
        }

        if (datos.idArchivosCompra?.length) {
          await activosRepository.vincularArchivos(
            cliente,
            { tipo: 'activo', idEntidad: idActivo, categoria: 'compra_garantia' },
            datos.idArchivosCompra,
          );
        }

        return idActivo;
      });
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError(`Ya existe un activo con el codigo ${codigo}`);
      }
      throw err;
    }

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'activos',
      idEntidad: idCreado,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
      metadatos: { codigo, nombre: datos.nombre },
    });

    const detalle = await activosRepository.obtenerActivo(idCreado, actor.partnersHabilitados);
    if (!detalle) throw new NotFoundError('Activo no encontrado');
    return detalle;
  },

  async actualizarActivo(
    actor: UsuarioAutenticado,
    idActivo: string,
    datos: ActualizarActivoBody,
    ctx: Contexto,
  ): Promise<ActivoDetalle> {
    const existente = await activosRepository.obtenerActivo(idActivo, actor.partnersHabilitados);
    if (!existente) throw new NotFoundError('Activo no encontrado');

    try {
      await withTransaction(async (cliente) => {
        const nuevosPendientes: string[] = [];
        if (datos.idArchivoFoto && datos.idArchivoFoto !== existente.idArchivoFoto) {
          nuevosPendientes.push(datos.idArchivoFoto);
        }
        if (datos.idArchivos?.length) {
          for (const id of datos.idArchivos) {
            if (!nuevosPendientes.includes(id)) nuevosPendientes.push(id);
          }
        }
        if (datos.idArchivosCompra?.length) {
          for (const id of datos.idArchivosCompra) {
            if (!nuevosPendientes.includes(id)) nuevosPendientes.push(id);
          }
        }

        if (nuevosPendientes.length > 0) {
          await archivosService.prepararParaActivo(cliente, {
            actor,
            idArchivos: nuevosPendientes,
            carpeta: 'activos',
            idEntidad: idActivo,
          });
        }

        const campos: Record<string, unknown> = { ...datos };
        if (datos.eliminarFotoPrincipal) {
          campos.idArchivoFoto = null;
        }
        delete campos.idArchivos;
        delete campos.idArchivosCompra;
        delete campos.eliminarFotoPrincipal;
        delete campos.eliminarIdArchivos;

        await activosRepository.actualizarActivo(cliente, idActivo, campos);

        if (datos.idArchivos?.length) {
          await activosRepository.vincularArchivos(
            cliente,
            { tipo: 'activo', idEntidad: idActivo, categoria: 'foto' },
            datos.idArchivos,
          );
        }

        if (datos.idArchivosCompra?.length) {
          await activosRepository.vincularArchivos(
            cliente,
            { tipo: 'activo', idEntidad: idActivo, categoria: 'compra_garantia' },
            datos.idArchivosCompra,
          );
        }

        if (datos.eliminarIdArchivos?.length) {
          await activosRepository.desvincularArchivosDeActivo(
            cliente,
            idActivo,
            datos.eliminarIdArchivos,
          );
        }
      });
    } catch (err) {
      if (esErrorUnico(err)) {
        throw new ConflictError('Ya existe otro activo con ese codigo');
      }
      throw err;
    }

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'activos',
      idEntidad: idActivo,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
    });

    const detalle = await activosRepository.obtenerActivo(idActivo, actor.partnersHabilitados);
    if (!detalle) throw new NotFoundError('Activo no encontrado');
    return detalle;
  },

  async darDeBajaActivo(
    actor: UsuarioAutenticado,
    idActivo: string,
    ctx: Contexto,
  ): Promise<void> {
    const existente = await activosRepository.obtenerActivo(idActivo, actor.partnersHabilitados);
    if (!existente) throw new NotFoundError('Activo no encontrado');

    await activosRepository.darDeBajaActivo(idActivo);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'activos',
      idEntidad: idActivo,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
      metadatos: { codigo: existente.codigo },
    });
  },

  // -------------------------------------------------------------------
  // Mantenimientos y reparaciones
  // -------------------------------------------------------------------
  async listarMantenimientos(
    actor: UsuarioAutenticado,
    q: ListarMantenimientosQuery,
  ): Promise<{
    items: MantenimientoActivo[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { items, total } = await activosRepository.listarMantenimientos({
      partnersHabilitados: actor.partnersHabilitados,
      idActivo: q.idActivo,
      estado: q.estado,
      tipo: q.tipo,
      prioridad: q.prioridad,
      busqueda: q.busqueda,
      soloVencidos: q.soloVencidos,
      limite: q.porPagina,
      desplazamiento: (q.pagina - 1) * q.porPagina,
    });

    return {
      items,
      paginacion: {
        pagina: q.pagina,
        porPagina: q.porPagina,
        total,
        totalPaginas: Math.max(1, Math.ceil(total / q.porPagina)),
      },
    };
  },

  async crearMantenimiento(
    actor: UsuarioAutenticado,
    datos: CrearMantenimientoBody,
    ctx: Contexto,
  ): Promise<MantenimientoActivo> {
    const activo = await activosRepository.obtenerActivo(datos.idActivo, actor.partnersHabilitados);
    if (!activo) throw new NotFoundError('Activo no encontrado');

    const idCreado = await withTransaction(async (cliente) => {
      const idMnt = await activosRepository.crearMantenimiento(cliente, {
        ...datos,
        creadoPor: actor.idUsuario,
      });

      if (datos.idArchivos?.length) {
        await archivosService.prepararParaActivo(cliente, {
          actor,
          idArchivos: datos.idArchivos,
          carpeta: 'mantenimientos',
          idEntidad: idMnt,
        });
        await activosRepository.vincularArchivos(
          cliente,
          { tipo: 'mantenimiento', idEntidad: idMnt },
          datos.idArchivos,
        );
      }

      if (datos.actualizarEstadoActivo && datos.estado === 'en_curso') {
        const nuevoEstado = datos.tipo === 'reparacion' ? 'en_reparacion' : 'en_mantenimiento';
        await activosRepository.actualizarActivo(cliente, datos.idActivo, { estado: nuevoEstado });
      }

      return idMnt;
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'activos_mantenimientos',
      idEntidad: idCreado,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
      metadatos: { idActivo: datos.idActivo, tipo: datos.tipo, estado: datos.estado },
    });

    const creado = await activosRepository.obtenerMantenimiento(idCreado);
    if (!creado) throw new NotFoundError('Mantenimiento no encontrado');
    return creado;
  },

  async actualizarMantenimiento(
    actor: UsuarioAutenticado,
    idMantenimiento: string,
    datos: ActualizarMantenimientoBody,
    ctx: Contexto,
  ): Promise<MantenimientoActivo> {
    const previo = await activosRepository.obtenerMantenimiento(idMantenimiento);
    if (!previo) throw new NotFoundError('Mantenimiento no encontrado');

    const activo = await activosRepository.obtenerActivo(previo.idActivo, actor.partnersHabilitados);
    if (!activo) throw new NotFoundError('Activo no encontrado');

    await withTransaction(async (cliente) => {
      if (datos.idArchivos?.length) {
        await archivosService.prepararParaActivo(cliente, {
          actor,
          idArchivos: datos.idArchivos,
          carpeta: 'mantenimientos',
          idEntidad: idMantenimiento,
        });
        await activosRepository.vincularArchivos(
          cliente,
          { tipo: 'mantenimiento', idEntidad: idMantenimiento },
          datos.idArchivos,
        );
      }

      const campos: Record<string, unknown> = { ...datos };
      delete campos.idArchivos;
      delete campos.actualizarEstadoActivo;

      const actualizado = await activosRepository.actualizarMantenimiento(
        cliente,
        idMantenimiento,
        campos,
      );

      if (actualizado && datos.actualizarEstadoActivo !== false) {
        if (actualizado.estado === 'en_curso') {
          const nuevoEstado =
            actualizado.tipo === 'reparacion' ? 'en_reparacion' : 'en_mantenimiento';
          await activosRepository.actualizarActivo(cliente, actualizado.idActivo, {
            estado: nuevoEstado,
          });
        } else if (
          actualizado.estado === 'completado' &&
          (activo.estado === 'en_mantenimiento' || activo.estado === 'en_reparacion')
        ) {
          const restaurado =
            activo.idResponsable || activo.responsableExterno ? 'asignado' : 'disponible';
          await activosRepository.actualizarActivo(cliente, actualizado.idActivo, {
            estado: restaurado,
          });
        }
      }
    });

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'activos_mantenimientos',
      idEntidad: idMantenimiento,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
    });

    const actualizado = await activosRepository.obtenerMantenimiento(idMantenimiento);
    if (!actualizado) throw new NotFoundError('Mantenimiento no encontrado');
    return actualizado;
  },

  async eliminarMantenimiento(
    actor: UsuarioAutenticado,
    idMantenimiento: string,
    ctx: Contexto,
  ): Promise<void> {
    const previo = await activosRepository.obtenerMantenimiento(idMantenimiento);
    if (!previo) throw new NotFoundError('Mantenimiento no encontrado');

    const activo = await activosRepository.obtenerActivo(previo.idActivo, actor.partnersHabilitados);
    if (!activo) throw new NotFoundError('Activo no encontrado');

    await activosRepository.eliminarMantenimiento(idMantenimiento);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'activos_mantenimientos',
      idEntidad: idMantenimiento,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
  },

  // -------------------------------------------------------------------
  // Imputaciones (historico con comentarios y fotos)
  // -------------------------------------------------------------------
  async listarImputaciones(
    actor: UsuarioAutenticado,
    q: ListarImputacionesQuery,
  ): Promise<{
    items: ImputacionActivo[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { items, total } = await activosRepository.listarImputaciones({
      partnersHabilitados: actor.partnersHabilitados,
      idActivo: q.idActivo,
      tipo: q.tipo,
      idPartner: q.idPartner,
      idUsuarioResponsable: q.idUsuarioResponsable,
      idCuenta: q.idCuenta,
      busqueda: q.busqueda,
      limite: q.porPagina,
      desplazamiento: (q.pagina - 1) * q.porPagina,
    });

    return {
      items,
      paginacion: {
        pagina: q.pagina,
        porPagina: q.porPagina,
        total,
        totalPaginas: Math.max(1, Math.ceil(total / q.porPagina)),
      },
    };
  },

  async crearImputacion(
    actor: UsuarioAutenticado,
    datos: CrearImputacionBody,
    ctx: Contexto,
  ): Promise<ImputacionActivo> {
    const activo = await activosRepository.obtenerActivo(datos.idActivo, actor.partnersHabilitados);
    if (!activo) throw new NotFoundError('Activo no encontrado');

    const idCreada = await withTransaction(async (cliente) => {
      const idImp = await activosRepository.crearImputacion(cliente, {
        ...datos,
        registradoPor: actor.idUsuario,
      });

      if (datos.idArchivos?.length) {
        await archivosService.prepararParaActivo(cliente, {
          actor,
          idArchivos: datos.idArchivos,
          carpeta: 'imputaciones',
          idEntidad: idImp,
        });
        await activosRepository.vincularArchivos(
          cliente,
          { tipo: 'imputacion', idEntidad: idImp },
          datos.idArchivos,
        );
      }

      // Sincroniza el estado y asignacion vigente del activo segun el movimiento
      const camposActivo: Record<string, unknown> = {};
      if (datos.condicionRegistrada) {
        camposActivo.condicion = datos.condicionRegistrada;
      }
      if (datos.idUbicacion !== undefined) {
        camposActivo.idUbicacion = datos.idUbicacion;
      }

      if (datos.tipo === 'asignacion' || datos.tipo === 'transferencia') {
        camposActivo.estado = 'asignado';
        if (datos.idPartner !== undefined) camposActivo.idPartner = datos.idPartner;
        if (datos.idUsuarioResponsable !== undefined) {
          camposActivo.idResponsable = datos.idUsuarioResponsable;
        }
        if (datos.responsableExterno !== undefined) {
          camposActivo.responsableExterno = datos.responsableExterno;
        }
        if (datos.idCuenta !== undefined) camposActivo.idCuenta = datos.idCuenta;
      } else if (datos.tipo === 'devolucion') {
        camposActivo.estado = 'disponible';
        camposActivo.idResponsable = null;
        camposActivo.responsableExterno = null;
        if (datos.idPartner !== undefined) camposActivo.idPartner = datos.idPartner;
        if (datos.idCuenta !== undefined) camposActivo.idCuenta = datos.idCuenta;
      } else if (datos.tipo === 'baja') {
        camposActivo.estado = 'dado_de_baja';
        camposActivo.activo = false;
      }

      if (Object.keys(camposActivo).length > 0) {
        await activosRepository.actualizarActivo(cliente, datos.idActivo, camposActivo);
      }

      return idImp;
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'activos_imputaciones',
      idEntidad: idCreada,
      resultado: 'exito',
      ip: ctx.ip,
      requestId: ctx.requestId,
      metadatos: {
        idActivo: datos.idActivo,
        tipo: datos.tipo,
        fotos: datos.idArchivos?.length ?? 0,
      },
    });

    const { items } = await activosRepository.listarImputaciones({
      partnersHabilitados: actor.partnersHabilitados,
      idActivo: datos.idActivo,
      limite: 25,
      desplazamiento: 0,
    });
    const creada = items.find((i) => i.idImputacion === idCreada);
    if (!creada) throw new NotFoundError('Imputacion no encontrada');
    return creada;
  },
};
