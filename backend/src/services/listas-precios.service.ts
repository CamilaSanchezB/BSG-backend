/**
 * Servicio de listas de precios.
 *
 * Decision del usuario sobre "Copiar de...": la lista creada a partir de otra
 * queda RELACIONADA con ella de forma permanente. Si cambian los valores de
 * la base, cambian los de la lista derivada; la derivada puede tener sus
 * propias filas para los productos que modifique.
 *
 * Lo que eso implica y esta implementado aqui:
 *   * al crear con `idListaBase` se copia el detalle de la base como punto de
 *     partida, y el vinculo QUEDA (no es un rastro historico);
 *   * una lista con hijas no se puede dar de baja: las dejaria sin de donde
 *     resolver sus precios;
 *   * solo se puede derivar de una lista de la MISMA clasificacion, porque
 *     una lista de proveedor contiene productos de compra y una de cliente
 *     productos de venta.
 *
 * No hay DELETE, por dos razones del esquema:
 *   * `productos_listas_precios` es ON DELETE CASCADE: borrar una lista se
 *     lleva todos sus precios sin preguntar;
 *   * `partners.id_lista_precio` es ON DELETE RESTRICT: una lista asignada a
 *     un partner devolveria un error de base crudo.
 */
import { withTransaction } from '../config/db.js';
import {
  listasPreciosRepository,
  type ListaPrecio,
} from '../repositories/listas-precios.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

function paginar(pagina: number, porPagina: number, total: number) {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

export const listasPreciosService = {
  async listar(entrada: {
    pagina: number;
    porPagina: number;
    busqueda?: string | undefined;
    clasificacion?: string | undefined;
    activo?: boolean | undefined;
  }): Promise<{
    items: ListaPrecio[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const { total, items } = await listasPreciosRepository.listar({
      busqueda: entrada.busqueda,
      clasificacion: entrada.clasificacion,
      activo: entrada.activo,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return { items, paginacion: paginar(entrada.pagina, entrada.porPagina, total) };
  },

  async obtener(idLista: string): Promise<ListaPrecio> {
    const lista = await listasPreciosRepository.obtenerPorId(idLista);
    if (!lista) throw new NotFoundError('Lista de precios no encontrada');
    return lista;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: {
      codigo: string;
      descripcion: string;
      clasificacion: 'cliente' | 'proveedor';
      idListaBase?: string | undefined;
      valorUm?: number | undefined;
    },
    contexto: Contexto,
  ): Promise<{ idListaPrecio: string; productosCopiados: number }> {
    if (await listasPreciosRepository.codigoTomado(entrada.codigo)) {
      throw new ConflictError(`Ya existe una lista con el codigo "${entrada.codigo}"`);
    }

    let base: ListaPrecio | null = null;

    if (entrada.idListaBase !== undefined) {
      base = await listasPreciosRepository.obtenerPorId(entrada.idListaBase);

      if (!base) {
        throw new BadRequestError('La lista base indicada no existe', [
          { campo: 'idListaBase', codigo: 'invalido', problema: 'la lista no existe' },
        ]);
      }

      /* Clasificaciones distintas mezclarian productos de compra en una lista
         de venta, o al reves. La lista de proveedor contiene productos con
         compra=true y la de cliente productos con venta=true: heredar
         cruzado dejaria filas que el detalle no deberia aceptar. */
      if (base.clasificacion !== entrada.clasificacion) {
        throw new BadRequestError(
          `No se puede derivar de una lista de ${base.clasificacion} una lista de ${entrada.clasificacion}`,
          [
            {
              campo: 'idListaBase',
              codigo: 'invalido',
              problema: 'la lista base tiene otra clasificacion',
            },
          ],
        );
      }

      if (!base.activo) {
        throw new BadRequestError('La lista base esta dada de baja', [
          { campo: 'idListaBase', codigo: 'invalido', problema: 'la lista base esta inactiva' },
        ]);
      }
    }

    const resultado = await withTransaction(async (cliente) => {
      const idLista = await listasPreciosRepository.crear(cliente, {
        codigo: entrada.codigo,
        descripcion: entrada.descripcion,
        clasificacion: entrada.clasificacion,
        idListaBase: entrada.idListaBase ?? null,
        /* Con base y sin factor explicito, 1.00: hereda los precios tal cual.
           Sin base, no hay nada que multiplicar. */
        valorUm:
          entrada.idListaBase === undefined ? null : (entrada.valorUm ?? 1),
      });

      const copiados =
        entrada.idListaBase === undefined
          ? 0
          : await listasPreciosRepository.copiarDetalle(
              cliente,
              entrada.idListaBase,
              idLista,
            );

      return { idLista, copiados };
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'listas_precios',
      idEntidad: resultado.idLista,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: entrada.codigo,
        clasificacion: entrada.clasificacion,
        ...(base !== null
          ? {
              derivaDe: base.codigo,
              factor: entrada.valorUm ?? 1,
              productosCopiados: resultado.copiados,
            }
          : {}),
      },
    });

    return {
      idListaPrecio: resultado.idLista,
      productosCopiados: resultado.copiados,
    };
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idLista: string,
    entrada: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      valorUm?: number | null | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<ListaPrecio> {
    const antes = await listasPreciosRepository.obtenerPorId(idLista);
    if (!antes) throw new NotFoundError('Lista de precios no encontrada');

    /* Dar de baja una lista con hijas las dejaria sin de donde resolver sus
       precios. Va con 409 y no 403: no depende de quien pide, y necesita un
       texto propio que nombre la cantidad. */
    if (entrada.activo === false && antes.cantidadHijas > 0) {
      const plural = antes.cantidadHijas === 1 ? 'lista' : 'listas';
      throw new ConflictError(
        `La lista "${antes.codigo}" es la base de ${antes.cantidadHijas} ${plural}. ` +
          `Si la das de baja, esas listas quedan sin de donde resolver sus precios.`,
      );
    }

    if (entrada.valorUm !== undefined && antes.listaBase === null) {
      throw new BadRequestError(
        'valorUm es el factor sobre la lista base, y esta lista no deriva de ninguna',
        [{ campo: 'valorUm', codigo: 'invalido', problema: 'la lista no tiene base' }],
      );
    }

    if (entrada.codigo !== undefined && entrada.codigo !== antes.codigo) {
      if (await listasPreciosRepository.codigoTomado(entrada.codigo, idLista)) {
        throw new ConflictError(`Ya existe una lista con el codigo "${entrada.codigo}"`);
      }
    }

    const aplicado = await listasPreciosRepository.actualizar(idLista, {
      ...entrada,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'La lista fue modificada por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await this.obtener(idLista);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'listas_precios',
      idEntidad: idLista,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: antes.codigo,
        ...(entrada.codigo !== undefined && entrada.codigo !== antes.codigo
          ? { codigoDesde: antes.codigo, codigoHacia: despues.codigo }
          : {}),
        ...(entrada.activo !== undefined
          ? { activoDesde: antes.activo, activoHacia: despues.activo }
          : {}),
        /* El factor cambia los precios de TODOS los productos heredados de
           una sola vez: es el cambio mas consecuente de esta pantalla. */
        ...(entrada.valorUm !== undefined
          ? { factorDesde: antes.valorUm, factorHacia: despues.valorUm }
          : {}),
      },
    });

    return despues;
  },
};
