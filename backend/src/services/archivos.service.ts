/**
 * Servicio de archivos adjuntos.
 *
 * Controles ISO 27001:
 *   A.8.7  el tipo se determina por CONTENIDO, no por la extension ni por el
 *          Content-Type que manda el cliente.
 *   A.8.3  la descarga revalida el alcance del usuario en el SQL; un ticket
 *          ajeno da 404 y no 403.
 *   A.8.12 la respuesta de descarga va como attachment + nosniff: servir
 *          inline un SVG o un HTML subido por un usuario desde el origen de
 *          la API seria XSS almacenado.
 *   A.8.6  limite de tamano y de cantidad por llamada.
 *
 * PENDIENTE declarado: no hay analisis antivirus. Un adjunto sin analizar es
 * un vector real y que el panel no lo ejecute no alcanza, porque el archivo
 * se descarga a la maquina de alguien. Anotado en
 * docs/seguridad/ISO-27001-controles.md como hallazgo abierto.
 */
import type { PoolClient } from 'pg';
import type { Readable } from 'node:stream';

import { env } from '../config/env.js';
import {
  abrirLectura,
  borrar,
  guardarPendiente,
  moverADefinitiva,
  rutaRelativaActivo,
  rutaRelativaDefinitiva,
} from '../config/almacenamiento.js';
import {
  archivosRepository,
  exploradorRepository,
  type AdjuntoListado,
  type ArchivoExplorador,
  type ArchivoSubido,
  type CarpetaCliente,
  type OrigenArchivo,
} from '../repositories/archivos.repository.js';
import {
  detectarTipo,
  extensionDe,
  mimesDeFamilia,
  EXTENSIONES_PERMITIDAS,
  type FamiliaArchivo,
} from '../utils/tipos-archivo.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import { logger } from '../utils/logger.js';
import type { UsuarioAutenticado } from '../types/auth.js';

const log = logger.child({ modulo: 'archivos' });

/** Tope de adjuntos por llamada. */
export const MAX_ADJUNTOS_POR_LLAMADA = 5;

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

export const archivosService = {
  /**
   * Guarda un archivo en el area de pendientes, sin vincularlo a nada.
   *
   * El nombre original se guarda en la base pero NUNCA se usa en disco: trae
   * traversal, longitud, encoding y colisiones. En disco el nombre es el uuid.
   */
  async subir(
    actor: UsuarioAutenticado,
    archivo: { nombreOriginal: string; contenido: Buffer },
    contexto: Contexto,
  ): Promise<ArchivoSubido> {
    if (archivo.contenido.length === 0) {
      throw new BadRequestError('El archivo esta vacio', [
        { campo: 'archivo', codigo: 'invalido', problema: 'el archivo no tiene contenido' },
      ]);
    }

    const extensionDeclarada = extensionDe(archivo.nombreOriginal);
    const tipo = detectarTipo(archivo.contenido, extensionDeclarada);

    if (!tipo) {
      auditar({
        accion: 'permiso.denegado',
        idUsuario: actor.idUsuario,
        entidad: 'archivos',
        resultado: 'fallo',
        ip: contexto.ip,
        requestId: contexto.requestId,
        metadatos: {
          motivo: 'tipo de archivo no permitido',
          /* El nombre declarado si, el contenido no: el nombre es util para
             investigar y no es el dato sensible. */
          nombreDeclarado: archivo.nombreOriginal,
          extensionDeclarada,
        },
      });
      throw new BadRequestError('Ese tipo de archivo no esta permitido', [
        {
          campo: 'archivo',
          codigo: 'valor_no_permitido',
          problema: 'el contenido del archivo no corresponde a un tipo permitido',
          opciones: EXTENSIONES_PERMITIDAS,
        },
      ]);
    }

    /* El id se genera en la base, pero la ruta lo necesita antes de escribir.
       Se resuelve al reves: se escribe con un uuid propio y ese mismo uuid se
       usa como id_archivo, para que ruta e id nunca se desincronicen. */
    const idArchivo = crypto.randomUUID();
    const ruta = await guardarPendiente(idArchivo, tipo.extension, archivo.contenido);

    let idGuardado: string;
    try {
      idGuardado = await archivosRepository.crear({
        nombre: archivo.nombreOriginal,
        ruta,
        mimeType: tipo.mime,
        tamanoBytes: archivo.contenido.length,
        idPropietario: actor.idUsuario,
      });
    } catch (err) {
      /* Si la fila no se pudo crear, el archivo en disco es basura: se borra
         en el momento en lugar de esperar a la limpieza por TTL. */
      await borrar(ruta).catch(() => undefined);
      throw err;
    }

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'archivos',
      idEntidad: idGuardado,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        nombre: archivo.nombreOriginal,
        mimeType: tipo.mime,
        tamanoBytes: archivo.contenido.length,
      },
    });

    return {
      idArchivo: idGuardado,
      nombre: archivo.nombreOriginal,
      mimeType: tipo.mime,
      tamanoBytes: archivo.contenido.length,
    };
  },

  /**
   * Vincula archivos pendientes a un ticket o a una entrada del hilo, y los
   * mueve a su carpeta definitiva.
   *
   * Corre DENTRO de la transaccion del alta: si el ticket no se crea, los
   * archivos no se vinculan y quedan pendientes para reintentar.
   *
   * El movimiento en disco se hace despues de las comprobaciones pero dentro
   * de la transaccion. Si la transaccion aborta despues de mover, el archivo
   * queda en la ruta definitiva con la fila apuntando a la vieja; la limpieza
   * por TTL no lo toca porque sigue sin vinculo. Es un resto en disco, no una
   * perdida de datos ni un acceso indebido.
   */
  async vincular(
    cliente: PoolClient,
    args: {
      actor: UsuarioAutenticado;
      idArchivos: string[];
      idTicket: string;
      codigoCliente: string;
      idCliente: string;
      idDetalle?: string | undefined;
    },
  ): Promise<void> {
    if (args.idArchivos.length === 0) return;

    if (args.idArchivos.length > MAX_ADJUNTOS_POR_LLAMADA) {
      throw new BadRequestError(
        `No se pueden adjuntar mas de ${MAX_ADJUNTOS_POR_LLAMADA} archivos por vez`,
        [{ campo: 'idArchivos', codigo: 'max_valor', problema: 'demasiados archivos', maximo: MAX_ADJUNTOS_POR_LLAMADA }],
      );
    }

    /* Duplicados en la misma llamada: el UNIQUE del esquema lo rechazaria con
       un error de insercion, pero un 400 explicito es mas util. */
    const unicos = new Set(args.idArchivos);
    if (unicos.size !== args.idArchivos.length) {
      throw new BadRequestError('Hay archivos repetidos en la lista', [
        { campo: 'idArchivos', codigo: 'invalido', problema: 'identificadores repetidos' },
      ]);
    }

    const pendientes = await archivosRepository.pendientesDe(
      cliente,
      args.actor.idUsuario,
      args.idArchivos,
    );

    /* Un id que no aparezca es: inexistente, de otro propietario, o ya
       vinculado. Los tres se responden igual, sin decir cual: distinguirlos
       permitiria sondear que UUIDs existen y de quien son. */
    if (pendientes.length !== args.idArchivos.length) {
      auditar({
        accion: 'permiso.denegado',
        idUsuario: args.actor.idUsuario,
        entidad: 'archivos',
        resultado: 'fallo',
        ip: undefined,
        requestId: '(en transaccion)',
        metadatos: {
          motivo: 'archivos inexistentes, de otro propietario o ya vinculados',
          pedidos: args.idArchivos.length,
          disponibles: pendientes.length,
        },
      });
      throw new BadRequestError(
        'Alguno de los archivos no existe, no es tuyo o ya esta adjuntado',
        [{ campo: 'idArchivos', codigo: 'invalido', problema: 'archivo no disponible' }],
      );
    }

    for (const p of pendientes) {
      const destino = rutaRelativaDefinitiva({
        codigoCliente: args.codigoCliente,
        idCliente: args.idCliente,
        idTicket: args.idTicket,
        idArchivo: p.idArchivo,
        extension: p.extension,
      });

      await moverADefinitiva(p.ruta, destino);
      await archivosRepository.actualizarRuta(cliente, p.idArchivo, destino);
      await archivosRepository.vincular(cliente, {
        idArchivo: p.idArchivo,
        ...(args.idDetalle ? { idDetalle: args.idDetalle } : { idTicket: args.idTicket }),
      });
    }
  },

  /**
   * Valida propiedad y disponibilidad de archivos pendientes y los mueve a su
   * carpeta definitiva dentro del modulo de activos (sin crear vinculo de ticket).
   */
  async prepararParaActivo(
    cliente: PoolClient,
    args: {
      actor: UsuarioAutenticado;
      idArchivos: string[];
      carpeta: 'activos' | 'imputaciones' | 'mantenimientos' | 'logos-qr';
      idEntidad: string;
    },
  ): Promise<void> {
    if (args.idArchivos.length === 0) return;

    if (args.idArchivos.length > MAX_ADJUNTOS_POR_LLAMADA) {
      throw new BadRequestError(
        `No se pueden adjuntar mas de ${MAX_ADJUNTOS_POR_LLAMADA} archivos por vez`,
        [{ campo: 'idArchivos', codigo: 'max_valor', problema: 'demasiados archivos', maximo: MAX_ADJUNTOS_POR_LLAMADA }],
      );
    }

    const unicos = new Set(args.idArchivos);
    if (unicos.size !== args.idArchivos.length) {
      throw new BadRequestError('Hay archivos repetidos en la lista', [
        { campo: 'idArchivos', codigo: 'invalido', problema: 'identificadores repetidos' },
      ]);
    }

    const pendientes = await archivosRepository.pendientesDe(
      cliente,
      args.actor.idUsuario,
      args.idArchivos,
    );

    if (pendientes.length !== args.idArchivos.length) {
      throw new BadRequestError(
        'Alguno de los archivos no existe, no es tuyo o ya esta adjuntado',
        [{ campo: 'idArchivos', codigo: 'invalido', problema: 'archivo no disponible' }],
      );
    }

    for (const p of pendientes) {
      const destino = rutaRelativaActivo({
        carpeta: args.carpeta,
        idEntidad: args.idEntidad,
        idArchivo: p.idArchivo,
        extension: p.extension,
      });
      await moverADefinitiva(p.ruta, destino);
      await archivosRepository.actualizarRuta(cliente, p.idArchivo, destino);
    }
  },

  /** Adjuntos de un ticket, ya filtrados por visibilidad. */
  async deTicket(idTicket: string, esAgente: boolean): Promise<AdjuntoListado[]> {
    return archivosRepository.deTicket(idTicket, esAgente);
  },

  /**
   * Prepara la descarga.
   *
   * 404 si el archivo no existe, si esta fuera del alcance del usuario o si
   * cuelga de una nota interna y el usuario no es agente. Los tres se
   * responden igual: un 403 confirmaria que el archivo existe.
   */
  async paraDescarga(
    usuario: UsuarioAutenticado,
    idArchivo: string,
    contexto: Contexto,
  ): Promise<{ nombre: string; mimeType: string; tamanoBytes: number; flujo: Readable }> {
    const usuariosClienteHabilitados =
      usuario.partnersHabilitados.length === 0 ||
      usuario.permisos.some((p) => p.modulo === 'tickets_cliente' && p.lectura)
        ? null
        : usuario.vinculosCliente.map((v) => v.idUsuarioCliente);

    const archivo = await archivosRepository.paraDescarga(
      idArchivo,
      usuario.partnersHabilitados,
      usuario.idAgente !== null,
      usuariosClienteHabilitados,
    );

    if (!archivo) throw new NotFoundError('Archivo no encontrado');

    auditar({
      accion: 'datos.exportados',
      idUsuario: usuario.idUsuario,
      entidad: 'archivos',
      idEntidad: idArchivo,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { nombre: archivo.nombre },
    });

    return {
      nombre: archivo.nombre,
      mimeType: archivo.mimeType,
      tamanoBytes: archivo.tamanoBytes,
      flujo: abrirLectura(archivo.ruta),
    };
  },

  /**
   * Limpieza de los huerfanos de la subida en dos pasos.
   *
   * Es la contrapartida del area de pendientes: si alguien elige archivos y
   * abandona el formulario, quedan en disco sin vinculo. Se borra la fila y
   * el archivo, en ese orden: si falla el borrado en disco queda un resto
   * inofensivo, mientras que al reves quedaria una fila apuntando a nada.
   */
  async limpiarPendientes(): Promise<number> {
    const vencidos = await archivosRepository.pendientesVencidos(
      env.ARCHIVOS_TTL_PENDIENTES_HORAS,
    );
    if (vencidos.length === 0) return 0;

    let borrados = 0;
    for (const v of vencidos) {
      try {
        await archivosRepository.eliminar(v.idArchivo);
        await borrar(v.ruta);
        borrados += 1;
      } catch (err) {
        log.warn(
          { idArchivo: v.idArchivo, err: err instanceof Error ? err.message : String(err) },
          'no se pudo limpiar un archivo pendiente',
        );
      }
    }

    log.info({ borrados, horas: env.ARCHIVOS_TTL_PENDIENTES_HORAS }, 'limpieza de pendientes');
    return borrados;
  },
};

/**
 * Servicio del explorador de archivos.
 *
 * Esta en su propio objeto y no en `archivosService` porque es otro modulo de
 * permisos: `archivos` habilita subir y bajar el adjunto de un ticket propio,
 * `explorador` habilita navegar el arbol de archivos de todos los clientes.
 * Ver db/migraciones/005-modulo-explorador.sql.
 *
 * Lo que NO hace, y es deliberado:
 *
 *   * no devuelve `ruta` -- el panel nunca construye la URL de un archivo,
 *     pide `GET /archivos/:id`. Es lo que permite mover el almacenamiento sin
 *     tocar el frontend, y evita publicar la estructura del disco;
 *   * no lista los archivos sin vincular (decision del usuario). Los sigue
 *     levantando la limpieza por TTL;
 *   * no borra. Ver el comentario al pie.
 */

/** Cuantos clientes puede pedir el arbol antes de que convenga paginar. */
const AVISO_ARBOL_CLIENTES = 200;

export const exploradorService = {
  async listar(
    usuario: UsuarioAutenticado,
    entrada: {
      pagina: number;
      porPagina: number;
      busqueda?: string | undefined;
      tipo?: FamiliaArchivo | undefined;
      idCliente?: string | undefined;
      idTicket?: string | undefined;
      origen?: OrigenArchivo | undefined;
      tipoComprobante?: string | undefined;
      desde?: string | undefined;
      hasta?: string | undefined;
    },
  ): Promise<{
    items: ArchivoExplorador[];
    paginacion: { pagina: number; porPagina: number; total: number; totalPaginas: number };
  }> {
    const familia = entrada.tipo ? mimesDeFamilia(entrada.tipo) : null;

    const { total, items } = await exploradorRepository.listar({
      partnersHabilitados: usuario.partnersHabilitados,
      esAgente: usuario.idAgente !== null,
      busqueda: entrada.busqueda,
      ...(familia ? { mimes: familia.mimes } : {}),
      mimesNegado: familia?.negado ?? false,
      idCliente: entrada.idCliente,
      idTicket: entrada.idTicket,
      origen: entrada.origen,
      tipoComprobante: entrada.tipoComprobante,
      desde: entrada.desde,
      hasta: entrada.hasta,
      limite: entrada.porPagina,
      desplazamiento: (entrada.pagina - 1) * entrada.porPagina,
    });

    return {
      items,
      paginacion: {
        pagina: entrada.pagina,
        porPagina: entrada.porPagina,
        total,
        totalPaginas: Math.ceil(total / entrada.porPagina),
      },
    };
  },

  /**
   * El arbol de carpetas:
   *
   *   <cliente>/
   *     comprobantes/<tipo>/   (solo los tipos que existen)
   *     tickets/<id>/
   *
   * No se pagina: es la lista de carpetas a dibujar, y una carpeta a medias
   * no sirve para navegar. El volumen esta acotado por la cantidad de
   * clientes con archivos. Si eso crece, se avisa en el log antes de que se
   * vuelva un problema de respuesta.
   */
  async arbol(
    usuario: UsuarioAutenticado,
    entrada: { idCliente?: string | undefined },
  ): Promise<{ items: CarpetaCliente[] }> {
    const items = await exploradorRepository.arbol({
      partnersHabilitados: usuario.partnersHabilitados,
      esAgente: usuario.idAgente !== null,
      mimesNegado: false,
      idCliente: entrada.idCliente,
      /* El arbol no se pagina, pero el repositorio comparte la firma con el
         listado. Un limite alto y explicito es mejor que ninguno: si algun
         dia hay mas, se corta en lugar de volcar la tabla entera. */
      limite: 10_000,
      desplazamiento: 0,
    });

    if (items.length >= AVISO_ARBOL_CLIENTES) {
      log.warn(
        { clientes: items.length },
        'el arbol de archivos crecio: conviene paginarlo por cliente',
      );
    }

    return { items };
  },
};

/* ---------------------------------------------------------------------
   NO HAY BORRADO EN EL EXPLORADOR
   ---------------------------------------------------------------------

   El usuario definio que (a) solo se podrian borrar los archivos SIN
   VINCULAR, porque `archivos_detalle_tickets` es ON DELETE RESTRICT y borrar
   un adjunto romperia el hilo del ticket, y (b) los archivos sin vincular no
   se muestran en el explorador.

   Juntas dejan al borrado sin ningun objetivo alcanzable: lo unico borrable
   es justamente lo que no se lista. Asi que no se expone
   `DELETE /archivos/:id`.

   Si en algun momento se quiere un "desvincular y borrar", es otra
   operacion: hay que decidir que pasa con la entrada del hilo que lo
   mencionaba.  */
