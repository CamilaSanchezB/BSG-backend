/**
 * Controlador de archivos adjuntos.
 *
 * Es el unico endpoint multipart de toda la API. El resto es JSON puro, y se
 * mantiene asi a proposito: el cliente del panel solo necesita una excepcion.
 */
import type { Request, RequestHandler, Response } from 'express';

import { archivosService, exploradorService } from '../services/archivos.service.js';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';
import type {
  ArbolArchivosQuery,
  ArchivoIdParams,
  ListarArchivosQuery,
} from '../schemas/archivos.schema.js';

function actorDe(req: Request) {
  if (!req.usuario) throw new UnauthorizedError();
  return req.usuario;
}

/**
 * Nombre seguro para el `Content-Disposition`.
 *
 * Se manda en las DOS formas: `filename` ASCII para clientes viejos y
 * `filename*` con UTF-8 percent-encoded para el resto. Las comillas y los
 * saltos de linea se eliminan del ASCII porque romperian la cabecera, que es
 * una inyeccion de cabecera HTTP en toda regla.
 */
function cabeceraNombre(nombre: string): string {
  const ascii = nombre
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');
  const utf8 = encodeURIComponent(nombre);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

export const archivosController = {
  subir: (async (req, res: Response) => {
    const actor = actorDe(req);

    /* multer deja el archivo en req.file con memoryStorage. Si no vino, o
       vino con otro nombre de campo, es un 400 del cliente. */
    const archivo = (req as Request & { file?: Express.Multer.File }).file;

    if (!archivo) {
      throw new BadRequestError(
        'Falta el archivo. Se espera multipart/form-data con el campo "archivo".',
        [{ campo: 'archivo', codigo: 'requerido', problema: 'no se recibio ningun archivo' }],
      );
    }

    const subido = await archivosService.subir(
      actor,
      { nombreOriginal: archivo.originalname, contenido: archivo.buffer },
      { ip: req.ip, requestId: req.requestId },
    );

    res.status(201).json(subido);
  }) satisfies RequestHandler as RequestHandler,

  descargar: (async (req, res: Response) => {
    const { id } = req.params as unknown as ArchivoIdParams;

    const archivo = await archivosService.paraDescarga(actorDe(req), id, {
      ip: req.ip,
      requestId: req.requestId,
    });

    /* attachment y nunca inline: un SVG o un HTML subido por un usuario y
       servido inline desde el origen de la API es XSS almacenado. Importa
       aunque el panel no los muestre, porque la URL se puede abrir sola.
       nosniff impide que el navegador ignore el Content-Type y adivine. */
    res.setHeader('Content-Disposition', cabeceraNombre(archivo.nombre));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', archivo.mimeType);
    if (archivo.tamanoBytes > 0) {
      res.setHeader('Content-Length', String(archivo.tamanoBytes));
    }
    /* Un adjunto puede tener datos de un cliente: no se cachea en proxies. */
    res.setHeader('Cache-Control', 'private, no-store');

    archivo.flujo.on('error', () => {
      /* El archivo esta en la base pero no en disco. Si todavia no se
         enviaron cabeceras se puede responder 404; si ya empezo el cuerpo,
         lo unico honesto es cortar la conexion. */
      if (!res.headersSent) {
        res.status(404).json({
          error: {
            codigo: 'NO_ENCONTRADO',
            mensaje: 'Archivo no encontrado',
            requestId: req.requestId,
          },
        });
      } else {
        res.destroy();
      }
    });

    archivo.flujo.pipe(res);
  }) satisfies RequestHandler as RequestHandler,
};

/**
 * Controlador del explorador de archivos.
 *
 * Separado de `archivosController` porque es otro modulo de permisos
 * (`explorador`, no `archivos`). Ver db/migraciones/005.
 */
export const exploradorController = {
  listar: (async (req, res: Response) => {
    const q = req.query as unknown as ListarArchivosQuery;

    res.json(
      await exploradorService.listar(actorDe(req), {
        pagina: q.pagina,
        porPagina: q.porPagina,
        busqueda: q.busqueda,
        tipo: q.tipo,
        idCliente: q.idCliente,
        idTicket: q.idTicket,
        origen: q.origen,
        tipoComprobante: q.tipoComprobante,
        desde: q.desde,
        hasta: q.hasta,
      }),
    );
  }) satisfies RequestHandler as RequestHandler,

  arbol: (async (req, res: Response) => {
    const q = req.query as unknown as ArbolArchivosQuery;

    res.json(await exploradorService.arbol(actorDe(req), { idCliente: q.idCliente }));
  }) satisfies RequestHandler as RequestHandler,
};
