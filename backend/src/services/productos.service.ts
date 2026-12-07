/**
 * Servicio de productos y de unidades de medida.
 *
 * No hay DELETE de productos, y es una decision explicita del esquema:
 *   - `detalle_comprobantes` es ON DELETE RESTRICT, asi que un producto ya
 *     facturado no se puede borrar y el usuario recibiria un error de base
 *     crudo;
 *   - `productos_listas_precios` es ON DELETE CASCADE, asi que borrar un
 *     producto le borraria TODOS sus precios historicos sin preguntar.
 * Con `activo` en la tabla, la baja logica (`PATCH activo: false`) cubre el
 * caso real sin ninguno de los dos riesgos.
 */
import {
  productosRepository,
  type Producto,
} from '../repositories/productos.repository.js';
import { unidadesRepository, type Unidad } from '../repositories/unidades.repository.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

function paginar(pagina: number, porPagina: number, total: number) {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

export const productosService = {
  async listar(entrada: {
    pagina: number;
    porPagina: number;
    busqueda?: string | undefined;
    activo?: boolean | undefined;
    tipo?: string | undefined;
    compra?: boolean | undefined;
    venta?: boolean | undefined;
    inventario?: boolean | undefined;
  }): Promise<{
    items: Producto[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { total, items } = await productosRepository.listar({
      busqueda: entrada.busqueda,
      activo: entrada.activo,
      tipo: entrada.tipo,
      compra: entrada.compra,
      venta: entrada.venta,
      inventario: entrada.inventario,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return { items, paginacion: paginar(entrada.pagina, entrada.porPagina, total) };
  },

  async obtener(idProducto: string): Promise<Producto> {
    const producto = await productosRepository.obtenerPorId(idProducto);
    if (!producto) throw new NotFoundError('Producto no encontrado');
    return producto;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: {
      codigo: string;
      descripcion: string;
      tipo: 'articulo' | 'servicio';
      idUnidadMedida: string;
      compra: boolean;
      venta: boolean;
      inventario: boolean;
    },
    contexto: Contexto,
  ): Promise<{ idProducto: string }> {
    await this.validarUnidad(entrada.idUnidadMedida);

    if (await productosRepository.codigoTomado(entrada.codigo)) {
      throw new ConflictError(`Ya existe un producto con el codigo "${entrada.codigo}"`);
    }

    const idProducto = await productosRepository.crear(entrada);

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'productos',
      idEntidad: idProducto,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: entrada.codigo,
        tipo: entrada.tipo,
        marcas: { compra: entrada.compra, venta: entrada.venta, inventario: entrada.inventario },
      },
    });

    return { idProducto };
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idProducto: string,
    entrada: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      tipo?: 'articulo' | 'servicio' | undefined;
      idUnidadMedida?: string | undefined;
      activo?: boolean | undefined;
      compra?: boolean | undefined;
      venta?: boolean | undefined;
      inventario?: boolean | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<Producto> {
    const antes = await productosRepository.obtenerPorId(idProducto);
    if (!antes) throw new NotFoundError('Producto no encontrado');

    if (entrada.idUnidadMedida !== undefined) {
      await this.validarUnidad(entrada.idUnidadMedida);
    }

    /* Las dos reglas se evaluan sobre el estado RESULTANTE y no sobre lo que
       vino en el cuerpo: un PATCH que solo manda `tipo: servicio` sobre un
       producto que ya tenia `inventario: true` tambien la viola. */
    const tipoFinal = entrada.tipo ?? (antes.tipo as 'articulo' | 'servicio');
    const inventarioFinal = entrada.inventario ?? antes.inventario;
    const compraFinal = entrada.compra ?? antes.compra;
    const ventaFinal = entrada.venta ?? antes.venta;

    if (tipoFinal === 'servicio' && inventarioFinal) {
      throw new BadRequestError('Un servicio no se puede marcar como inventariable', [
        {
          campo: entrada.tipo !== undefined ? 'tipo' : 'inventario',
          codigo: 'invalido',
          problema: 'tipo servicio es incompatible con inventario',
        },
      ]);
    }

    if (!compraFinal && !ventaFinal && !inventarioFinal) {
      throw new BadRequestError(
        'El producto tiene que estar marcado como compra, venta o inventario',
        [
          {
            campo: 'compra',
            codigo: 'invalido',
            problema: 'hay que marcar al menos una de las tres',
          },
        ],
      );
    }

    if (entrada.codigo !== undefined && entrada.codigo !== antes.codigo) {
      if (await productosRepository.codigoTomado(entrada.codigo, idProducto)) {
        throw new ConflictError(`Ya existe un producto con el codigo "${entrada.codigo}"`);
      }
    }

    const aplicado = await productosRepository.actualizar(idProducto, {
      ...entrada,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      /* El producto existe (se leyo arriba) y no se actualizo ninguna fila:
         la unica causa posible es el testigo de concurrencia desactualizado. */
      throw new ConflictError(
        'El producto fue modificado por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(idProducto);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'productos',
      idEntidad: idProducto,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: antes.codigo,
        /* El cambio de codigo se registra con el antes y el despues: es el
           dato que un comprobante ya emitido puede mostrar impreso. */
        ...(entrada.codigo !== undefined && entrada.codigo !== antes.codigo
          ? {
              codigoDesde: antes.codigo,
              codigoHacia: despues.codigo,
              vecesFacturado: antes.vecesFacturado,
            }
          : {}),
        ...(entrada.activo !== undefined
          ? { activoDesde: antes.activo, activoHacia: despues.activo }
          : {}),
      },
    });

    return despues;
  },

  async validarUnidad(idUnidad: string): Promise<void> {
    const unidad = await unidadesRepository.obtenerPorId(idUnidad);
    if (!unidad) {
      throw new BadRequestError('La unidad de medida indicada no existe', [
        { campo: 'idUnidadMedida', codigo: 'invalido', problema: 'la unidad no existe' },
      ]);
    }
    if (!unidad.activo) {
      throw new BadRequestError('La unidad de medida indicada esta dada de baja', [
        { campo: 'idUnidadMedida', codigo: 'invalido', problema: 'la unidad esta inactiva' },
      ]);
    }
  },
};

// ---------------------------------------------------------------------------

export const unidadesService = {
  async listar(soloActivas: boolean): Promise<{ items: Unidad[] }> {
    return { items: await unidadesRepository.listar(soloActivas) };
  },

  async obtener(idUnidad: string): Promise<Unidad> {
    const unidad = await unidadesRepository.obtenerPorId(idUnidad);
    if (!unidad) throw new NotFoundError('Unidad de medida no encontrada');
    return unidad;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: { codigo: string; descripcion: string; simbolo: string; orden: number },
    contexto: Contexto,
  ): Promise<{ idUnidad: string }> {
    if (await unidadesRepository.codigoTomado(entrada.codigo)) {
      throw new ConflictError(`Ya existe una unidad con el codigo "${entrada.codigo}"`);
    }

    const idUnidad = await unidadesRepository.crear(entrada);

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'unidades_medida',
      idEntidad: idUnidad,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { codigo: entrada.codigo, descripcion: entrada.descripcion },
    });

    return { idUnidad };
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idUnidad: string,
    entrada: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      simbolo?: string | undefined;
      orden?: number | undefined;
      activo?: boolean | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<Unidad> {
    const antes = await unidadesRepository.obtenerPorId(idUnidad);
    if (!antes) throw new NotFoundError('Unidad de medida no encontrada');

    /* El codigo de una unidad del sistema no se cambia: hay productos y
       documentos que la nombran, y el seed la vuelve a crear con el codigo
       original en la proxima aplicacion, con lo cual quedarian dos. */
    if (antes.esDelSistema && entrada.codigo !== undefined && entrada.codigo !== antes.codigo) {
      throw new ConflictError(
        `La unidad "${antes.codigo}" es del sistema y su codigo no se puede cambiar. La descripcion y el simbolo si.`,
      );
    }

    if (entrada.codigo !== undefined && entrada.codigo !== antes.codigo) {
      if (await unidadesRepository.codigoTomado(entrada.codigo, idUnidad)) {
        throw new ConflictError(`Ya existe una unidad con el codigo "${entrada.codigo}"`);
      }
    }

    const aplicado = await unidadesRepository.actualizar(idUnidad, {
      ...entrada,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'La unidad fue modificada por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(idUnidad);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'unidades_medida',
      idEntidad: idUnidad,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { codigo: antes.codigo },
    });

    return despues;
  },

  /**
   * Borrado fisico, con dos guardas.
   *
   * Van con 409 y no 403: no dependen de quien pide, estan prohibidos para
   * todos por el estado del recurso, y los dos necesitan un texto propio.
   * Sin la segunda, la FK `productos_unidad_fk` (RESTRICT) devolveria un
   * error de base crudo.
   */
  async eliminar(
    actor: UsuarioAutenticado,
    idUnidad: string,
    contexto: Contexto,
  ): Promise<void> {
    const unidad = await unidadesRepository.obtenerPorId(idUnidad);
    if (!unidad) throw new NotFoundError('Unidad de medida no encontrada');

    if (unidad.esDelSistema) {
      throw new ConflictError(
        `La unidad "${unidad.codigo}" es del sistema y no se puede borrar. Se puede dar de baja con activo: false.`,
      );
    }

    if (unidad.cantidadProductos > 0) {
      const plural = unidad.cantidadProductos === 1 ? 'producto' : 'productos';
      throw new ConflictError(
        `La unidad "${unidad.codigo}" la usan ${unidad.cantidadProductos} ${plural}. Cambiales la unidad antes de borrarla, o dala de baja con activo: false.`,
      );
    }

    await unidadesRepository.eliminar(idUnidad);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'unidades_medida',
      idEntidad: idUnidad,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { codigo: unidad.codigo, descripcion: unidad.descripcion },
    });
  },
};
