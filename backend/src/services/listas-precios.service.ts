/**
 * Servicio de listas de precios (la cabecera; el detalle esta en
 * `listas-precios-detalle.service.ts`).
 *
 * Decision del usuario sobre "Copiar de...": la lista creada a partir de otra
 * queda RELACIONADA con ella de forma permanente, y hereda en dos planos.
 *
 *   * LOS RENGLONES. Un producto sin fila propia se resuelve con la fila de
 *     la base, recursivo. La hija arranca VACIA: no se copia el detalle, se
 *     resuelve contra la base cada vez que se consulta. Una copia habria
 *     congelado un snapshot y la hija no habria visto nunca un cambio de la
 *     base en los productos que nadie toco.
 *
 *   * EL VALOR DE LA UNIDAD MONETARIA. `valorUm` en NULL significa "hereda el
 *     de la base", asi que cambiar el de la base cambia los precios
 *     `unidad_monetaria` de las hijas — y no toca los estaticos. Por eso al
 *     crear una hija `valorUm` queda en NULL y no en 1: un 1 habria
 *     significado "tengo mi propio valor" y la herencia que se pidio no
 *     habria ocurrido nunca.
 *
 * `valorUm` NO es un factor sobre los precios de la base. Lo fue en la
 * documentacion hasta la migracion 010, cuando el detalle no existia; es el
 * VALOR de la unidad monetaria de la lista. De ahi sale que ahora se acepte
 * TAMBIEN en una lista sin base: es en la raiz de la cadena donde el valor se
 * carga, y prohibirlo ahi dejaba a las listas raiz sin poder resolver un solo
 * precio por unidad monetaria.
 *
 * Lo demas que sigue valiendo:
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
import { listasPreciosDetalleRepository } from '../repositories/listas-precios-detalle.repository.js';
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
      valorUm?: number | null | undefined;
    },
    contexto: Contexto,
  ): Promise<{ idListaPrecio: string }> {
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

    const idLista = await withTransaction((cliente) =>
      listasPreciosRepository.crear(cliente, {
        codigo: entrada.codigo,
        descripcion: entrada.descripcion,
        clasificacion: entrada.clasificacion,
        idListaBase: entrada.idListaBase ?? null,
        /* NULL y no 1: en una lista con base, NULL es "hereda el valor de la
           unidad monetaria de la base", que es lo que se pidio. Un 1 habria
           sido un valor propio que corta la herencia. En una lista sin base,
           NULL es "todavia no hay valor cargado" y el detalle no va a aceptar
           renglones por unidad monetaria hasta que lo haya. */
        valorUm: entrada.valorUm ?? null,
      }),
    );

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'listas_precios',
      idEntidad: idLista,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: entrada.codigo,
        clasificacion: entrada.clasificacion,
        ...(base !== null ? { derivaDe: base.codigo } : {}),
        /* Un valorUm propio desde el alta corta la herencia del valor de la
           unidad monetaria: queda registrado porque despues explica por que
           esta lista no se movio cuando se repricio la base. */
        ...(entrada.valorUm !== undefined && entrada.valorUm !== null
          ? { valorUmPropio: entrada.valorUm }
          : {}),
      },
    });

    return { idListaPrecio: idLista };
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

    /* Quitar `valorUm` (ponerlo en null) es valido cuando la lista hereda de
       una base que si resuelve un valor — ahi simplemente vuelve a heredar.
       Pero si dejarlo en null deja a esta lista (y a las hijas que heredan de
       ella) sin valor efectivo habiendo renglones `unidad_monetaria`, esos
       renglones quedarian sin precio resuelto. */
    if (entrada.valorUm === null && antes.valorUm !== null) {
      const respaldoBase =
        antes.listaBase === null
          ? null
          : (await listasPreciosDetalleRepository.resolverValorUm(antes.listaBase.idListaPrecio))
              .valorUm;

      if (respaldoBase === null) {
        const dependientes = await listasPreciosDetalleRepository.renglonesUmQueDependenDe(
          idLista,
        );
        if (dependientes > 0) {
          const plural = dependientes === 1 ? 'renglon' : 'renglones';
          throw new ConflictError(
            `No se puede quitar el valor de la unidad monetaria de "${antes.codigo}": ` +
              `hay ${dependientes} ${plural} por unidad monetaria que dependen de el.`,
          );
        }
      }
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
        /* Cambiar valorUm reprecia todos los renglones unidad_monetaria de
           esta lista y de las hijas que no tienen valor propio (no toca los
           estaticos): es el cambio mas consecuente de esta pantalla. */
        ...(entrada.valorUm !== undefined
          ? { valorUmDesde: antes.valorUm, valorUmHacia: despues.valorUm }
          : {}),
      },
    });

    return despues;
  },
};
