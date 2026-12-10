/**
 * Servicio del detalle de listas de precios: la vinculacion con productos.
 *
 * Tres reglas de negocio viven aca y no en la base, porque ninguna de las
 * tres se puede escribir como CHECK de una sola tabla:
 *
 *   1. UNA LISTA DE PROVEEDOR SOLO ACEPTA PRODUCTOS DE COMPRA, y una de
 *      cliente solo de venta. Cruza `listas_precios.clasificacion` con
 *      `productos.compra` / `productos.venta`.
 *
 *   2. UN RENGLON `unidad_monetaria` NECESITA UN VALOR DE UNIDAD MONETARIA
 *      que la lista resuelva, propio o heredado. Sin el, el renglon se
 *      guardaria sin poder decir cuanto vale. Es un 400 en el alta y no un
 *      null en la lectura: dejar entrar la fila y mostrarla vacia traslada el
 *      problema a la pantalla.
 *
 *   3. LAS FILAS SE CARGAN EN LISTAS ACTIVAS. Una lista dada de baja sigue
 *      siendo consultable —las hijas resuelven contra ella— pero no es donde
 *      alguien quiere estar cargando precios.
 *
 * Lo que NO esta aca: la herencia. Esa es una propiedad de la consulta, no
 * una operacion. Nadie "propaga" nada al cambiar el valor de la unidad
 * monetaria de una lista base: las hijas lo resuelven cada vez que se las
 * consulta, y por eso el cambio no puede quedar a medias ni dejar hijas
 * desincronizadas.
 */
import { withTransaction } from '../config/db.js';
import { listasPreciosRepository } from '../repositories/listas-precios.repository.js';
import type { ListaPrecio } from '../repositories/listas-precios.repository.js';
import {
  listasPreciosDetalleRepository,
  type AtributosProducto,
  type RenglonLista,
  type RenglonParaGuardar,
  type TipoPrecio,
} from '../repositories/listas-precios-detalle.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import type { CampoInvalido } from '../middlewares/validate.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

/** Lo que la pantalla necesita de la cabecera para pintar la grilla. */
interface CabeceraDeDetalle {
  idListaPrecio: string;
  codigo: string;
  descripcion: string;
  clasificacion: string;
  activo: boolean;
  valorUm: number | null;
  valorUmEfectivo: number | null;
  valorUmHeredadoDe: { idListaPrecio: string; codigo: string } | null;
  listaBase: { idListaPrecio: string; codigo: string } | null;
}

export interface EntradaRenglon {
  idProducto: string;
  tipoPrecio: TipoPrecio;
  precio?: number | undefined;
  cantidadUm?: number | undefined;
}

function cabeceraDe(lista: ListaPrecio): CabeceraDeDetalle {
  return {
    idListaPrecio: lista.idListaPrecio,
    codigo: lista.codigo,
    descripcion: lista.descripcion,
    clasificacion: lista.clasificacion,
    activo: lista.activo,
    valorUm: lista.valorUm,
    valorUmEfectivo: lista.valorUmEfectivo,
    valorUmHeredadoDe: lista.valorUmHeredadoDe,
    listaBase: lista.listaBase,
  };
}

function paginar(pagina: number, porPagina: number, total: number) {
  return { pagina, porPagina, total, totalPaginas: Math.ceil(total / porPagina) };
}

/** El atributo del producto que la clasificacion de la lista exige. */
function atributoExigido(clasificacion: string): 'compra' | 'venta' {
  return clasificacion === 'proveedor' ? 'compra' : 'venta';
}

async function obtenerLista(idLista: string): Promise<ListaPrecio> {
  const lista = await listasPreciosRepository.obtenerPorId(idLista);
  if (!lista) throw new NotFoundError('Lista de precios no encontrada');
  return lista;
}

function exigirListaActiva(lista: ListaPrecio): void {
  if (!lista.activo) {
    throw new ConflictError(
      `La lista "${lista.codigo}" esta dada de baja: no se le pueden cargar ni modificar precios.`,
    );
  }
}

/**
 * Valida los productos de una tanda contra la clasificacion de la lista.
 *
 * Devuelve TODOS los problemas y no el primero: la pantalla del alta masiva
 * necesita marcar cada renglon que no entra, y hacerlo de a uno obligaria a
 * reintentar tantas veces como productos mal elegidos haya.
 *
 * `prefijo` arma la ruta del campo con el indice (`items.3.idProducto`): sin
 * el indice el cliente sabe que algo esta mal pero no donde pintarlo.
 */
function problemasDeProductos(
  lista: ListaPrecio,
  entradas: EntradaRenglon[],
  atributos: AtributosProducto[],
  prefijo: (indice: number) => string,
): CampoInvalido[] {
  const porId = new Map(atributos.map((a) => [a.idProducto, a]));
  const exigido = atributoExigido(lista.clasificacion);
  const problemas: CampoInvalido[] = [];

  entradas.forEach((entrada, indice) => {
    const campo = prefijo(indice);
    const producto = porId.get(entrada.idProducto);

    if (!producto) {
      problemas.push({
        campo,
        codigo: 'invalido',
        problema: 'el producto no existe',
      });
      return;
    }

    if (!producto.activo) {
      problemas.push({
        campo,
        codigo: 'invalido',
        problema: `el producto "${producto.codigo}" esta dado de baja`,
      });
      return;
    }

    if (!producto[exigido]) {
      problemas.push({
        campo,
        codigo: 'invalido',
        problema:
          `el producto "${producto.codigo}" no es de ${exigido}, y esta es una lista de ` +
          `${lista.clasificacion}`,
      });
    }
  });

  return problemas;
}

/** Dos renglones del mismo producto en una tanda: hay que elegir uno. */
function problemasDeDuplicados(
  entradas: EntradaRenglon[],
  prefijo: (indice: number) => string,
): CampoInvalido[] {
  const vistos = new Map<string, number>();
  const problemas: CampoInvalido[] = [];

  entradas.forEach((entrada, indice) => {
    const primero = vistos.get(entrada.idProducto);
    if (primero === undefined) {
      vistos.set(entrada.idProducto, indice);
      return;
    }
    problemas.push({
      campo: prefijo(indice),
      codigo: 'invalido',
      problema: `el producto ya viene en el renglon ${primero}`,
    });
  });

  return problemas;
}

/**
 * Los renglones por unidad monetaria no entran si la lista no resuelve un
 * valor para esa unidad.
 */
function problemaDeUnidadMonetaria(
  lista: ListaPrecio,
  entradas: EntradaRenglon[],
  valorUmEfectivo: number | null,
): CampoInvalido[] {
  if (valorUmEfectivo !== null) return [];

  const conUm = entradas.filter((e) => e.tipoPrecio === 'unidad_monetaria');
  if (conUm.length === 0) return [];

  const dondeCargarlo =
    lista.listaBase === null
      ? `Cargale el valorUm a la lista "${lista.codigo}"`
      : `Cargale el valorUm a la lista "${lista.codigo}" o a su base "${lista.listaBase.codigo}"`;

  return [
    {
      campo: 'valorUm',
      codigo: 'invalido',
      problema:
        `la lista no tiene valor de unidad monetaria, ni propio ni heredado, asi que un precio ` +
        `por unidad monetaria no se puede resolver. ${dondeCargarlo}.`,
    },
  ];
}

function aRenglonParaGuardar(entrada: EntradaRenglon): RenglonParaGuardar {
  /* Las dos columnas se escriben siempre, una con valor y la otra en null: el
     CHECK de la base exige que la del otro tipo quede vacia, y asi cambiar de
     tipo de precio limpia la anterior sin un paso aparte. */
  return {
    idProducto: entrada.idProducto,
    tipoPrecio: entrada.tipoPrecio,
    precio: entrada.tipoPrecio === 'estatico' ? (entrada.precio ?? 0) : null,
    cantidadUm:
      entrada.tipoPrecio === 'unidad_monetaria' ? (entrada.cantidadUm ?? 0) : null,
  };
}

export const listasPreciosDetalleService = {
  async listar(
    idLista: string,
    entrada: {
      pagina: number;
      porPagina: number;
      busqueda?: string | undefined;
      tipoPrecio?: TipoPrecio | undefined;
      soloPropios?: boolean | undefined;
    },
  ): Promise<{
    lista: CabeceraDeDetalle;
    items: RenglonLista[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const lista = await obtenerLista(idLista);

    const { total, items } = await listasPreciosDetalleRepository.listar(idLista, {
      busqueda: entrada.busqueda,
      tipoPrecio: entrada.tipoPrecio,
      soloPropios: entrada.soloPropios,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return {
      lista: cabeceraDe(lista),
      items,
      paginacion: paginar(entrada.pagina, entrada.porPagina, total),
    };
  },

  /**
   * Alta o reemplazo del precio de UN producto en la lista.
   *
   * Es un PUT y no un POST + PATCH porque la identidad del renglon es el par
   * (lista, producto) y la pantalla hace la misma cosa en los dos casos: "en
   * esta lista este producto vale esto". Si la fila venia heredada, queda
   * sobreescrita con una propia.
   */
  async guardar(
    actor: UsuarioAutenticado,
    idLista: string,
    entrada: EntradaRenglon,
    contexto: Contexto,
  ): Promise<RenglonLista> {
    const lista = await obtenerLista(idLista);
    exigirListaActiva(lista);

    const atributos = await listasPreciosDetalleRepository.atributosDeProductos([
      entrada.idProducto,
    ]);

    /* El producto va en la URL, asi que el campo que el cliente tiene que
       corregir es el de la ruta, no uno del body. */
    const problemas = problemasDeProductos(
      lista,
      [entrada],
      atributos,
      () => 'idProducto',
    );

    problemas.push(
      ...problemaDeUnidadMonetaria(lista, [entrada], lista.valorUmEfectivo),
    );

    if (problemas.length > 0) {
      throw new BadRequestError('El producto no puede tener precio en esta lista', problemas);
    }

    /* Para auditar hay que saber si la fila ya era propia: una fila heredada
       que se sobreescribe es un alta, no una modificacion. */
    const antes = await listasPreciosDetalleRepository.obtenerRenglon(
      idLista,
      entrada.idProducto,
    );
    const eraPropia = antes !== null && !antes.heredado;

    await withTransaction((cliente) =>
      listasPreciosDetalleRepository.guardarRenglones(cliente, idLista, [
        aRenglonParaGuardar(entrada),
      ]),
    );

    const renglon = await listasPreciosDetalleRepository.obtenerRenglon(
      idLista,
      entrada.idProducto,
    );
    if (!renglon) {
      throw new Error('el renglon recien guardado no se puede leer');
    }

    auditar({
      accion: eraPropia ? 'registro.modificado' : 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'productos_listas_precios',
      idEntidad: `${idLista}/${entrada.idProducto}`,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        lista: lista.codigo,
        producto: renglon.codigo,
        tipoPrecio: renglon.tipoPrecio,
        precioResuelto: renglon.precioResuelto,
        ...(eraPropia && antes !== null
          ? {
              tipoPrecioDesde: antes.tipoPrecio,
              precioResueltoDesde: antes.precioResuelto,
            }
          : {}),
        ...(antes !== null && antes.heredado
          ? { sobreescribeHeredadoDe: antes.listaOrigen.codigo }
          : {}),
      },
    });

    return renglon;
  },

  /**
   * Alta masiva: "traer articulos" a la lista.
   *
   * Todo o nada. Una tanda a medias dejaria a la persona sin saber que
   * renglones entraron, y la pantalla tendria que diferenciar los que ya
   * estaban de los que se cargaron en el intento anterior.
   */
  async altaMasiva(
    actor: UsuarioAutenticado,
    idLista: string,
    entradas: EntradaRenglon[],
    contexto: Contexto,
  ): Promise<{ guardados: number; items: RenglonLista[] }> {
    const lista = await obtenerLista(idLista);
    exigirListaActiva(lista);

    const prefijo = (indice: number) => `items.${indice}.idProducto`;

    const atributos = await listasPreciosDetalleRepository.atributosDeProductos(
      entradas.map((e) => e.idProducto),
    );

    const problemas = [
      ...problemasDeDuplicados(entradas, prefijo),
      ...problemasDeProductos(lista, entradas, atributos, prefijo),
      ...problemaDeUnidadMonetaria(lista, entradas, lista.valorUmEfectivo),
    ];

    if (problemas.length > 0) {
      throw new BadRequestError(
        'Hay productos que no pueden tener precio en esta lista',
        problemas,
      );
    }

    const guardados = await withTransaction((cliente) =>
      listasPreciosDetalleRepository.guardarRenglones(
        cliente,
        idLista,
        entradas.map(aRenglonParaGuardar),
      ),
    );

    /* Se devuelven los renglones RESUELTOS de los productos de la tanda, no
       los datos que llegaron: el `precioResuelto` lo calcula el SQL y es lo
       que la grilla tiene que mostrar. */
    const { items } = await listasPreciosDetalleRepository.listar(idLista, {
      productos: entradas.map((e) => e.idProducto),
      limite: entradas.length,
      desplazamiento: 0,
    });

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'productos_listas_precios',
      idEntidad: idLista,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        lista: lista.codigo,
        renglones: guardados,
        estaticos: entradas.filter((e) => e.tipoPrecio === 'estatico').length,
        porUnidadMonetaria: entradas.filter((e) => e.tipoPrecio === 'unidad_monetaria')
          .length,
      },
    });

    return { guardados, items };
  },

  /**
   * Quita la fila PROPIA de la lista.
   *
   * Despues de esto el producto no necesariamente desaparece de la grilla: si
   * la base tiene fila para el, vuelve a heredarla. La respuesta devuelve con
   * que quedo justamente para que la pantalla no tenga que adivinarlo —y es
   * la diferencia entre "se borro el precio" y "volvio a heredar el de BASE",
   * que son dos mensajes distintos para la persona.
   *
   * Pedir el borrado de una fila que la lista no tiene propia es un 404 y no
   * un 204 idempotente: la pantalla ofrece "volver a heredar" solo sobre las
   * filas propias, asi que un DELETE sobre una heredada es un error de la
   * pantalla y conviene que se vea.
   */
  async borrar(
    actor: UsuarioAutenticado,
    idLista: string,
    idProducto: string,
    contexto: Contexto,
  ): Promise<{ renglon: RenglonLista | null }> {
    const lista = await obtenerLista(idLista);
    exigirListaActiva(lista);

    const antes = await listasPreciosDetalleRepository.obtenerRenglon(
      idLista,
      idProducto,
    );

    const borrado = await listasPreciosDetalleRepository.borrarRenglon(
      idLista,
      idProducto,
    );

    if (!borrado) {
      throw new NotFoundError(
        antes !== null
          ? `El precio de este producto no es propio de "${lista.codigo}": se hereda de ` +
            `"${antes.listaOrigen.codigo}". Para cambiarlo, modificalo en esa lista.`
          : 'Este producto no tiene precio en esta lista',
      );
    }

    const renglon = await listasPreciosDetalleRepository.obtenerRenglon(
      idLista,
      idProducto,
    );

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      idEntidad: `${idLista}/${idProducto}`,
      entidad: 'productos_listas_precios',
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        lista: lista.codigo,
        ...(antes !== null
          ? { producto: antes.codigo, precioResueltoDesde: antes.precioResuelto }
          : {}),
        /* Lo mas importante del evento: si quedo heredando, el producto sigue
           teniendo precio en esta lista y puede ser OTRO. */
        ...(renglon !== null
          ? {
              quedaHeredadoDe: renglon.listaOrigen.codigo,
              precioResueltoHacia: renglon.precioResuelto,
            }
          : { quedaSinPrecio: true }),
      },
    });

    return { renglon };
  },
};
