/**
 * Rutas de archivos adjuntos.
 *
 * `POST /archivos` es el UNICO endpoint multipart de la API. El limite de
 * tamano lo aplica multer antes de parsear el cuerpo completo, asi que un
 * archivo demasiado grande se corta sin llegar a memoria entero.
 *
 * memoryStorage y no diskStorage a proposito: hace falta tener los bytes para
 * detectar el tipo por contenido ANTES de escribir nada en disco. Con un tope
 * de 10 MB por archivo el costo en memoria esta acotado.
 */
import { Router } from 'express';
import multer from 'multer';

import { env } from '../config/env.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import { archivosController, exploradorController } from '../controllers/archivos.controller.js';
import {
  arbolArchivosQuery,
  archivoIdParams,
  listarArchivosQuery,
} from '../schemas/archivos.schema.js';

const subida = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.ARCHIVOS_TAMANO_MAX_MB * 1024 * 1024,
    files: 1,
    /* Tope de campos y de longitud de nombre: un multipart con miles de
       campos es una denegacion de servicio barata (A.8.6). */
    fields: 5,
    fieldNameSize: 100,
  },
});

export const archivosRouter = Router();

archivosRouter.use(authenticate);

archivosRouter.post(
  '/',
  authorize('archivos', 'escritura'),
  subida.single('archivo'),
  archivosController.subir,
);

/* ---------------------------------------------------------------------
   Explorador
   ---------------------------------------------------------------------

   Van ANTES de `/:id`: Express resuelve por orden de declaracion, asi que
   con `/:id` primero una peticion a `/arbol` entraria ahi y moriria en la
   validacion de UUID con un 400 incomprensible.

   Permiso `explorador`, no `archivos`. Son dos modulos distintos porque son
   dos cosas distintas: `archivos` habilita subir y bajar el adjunto de un
   ticket propio (lo necesita un usuario de cliente), `explorador` habilita
   navegar el arbol de archivos de todos los clientes. Quien tiene acceso se
   administra desde el ABM de roles. Ver db/migraciones/005.  */

archivosRouter.get(
  '/',
  authorize('explorador', 'lectura'),
  validate({ query: listarArchivosQuery }),
  exploradorController.listar,
);

archivosRouter.get(
  '/arbol',
  authorize('explorador', 'lectura'),
  validate({ query: arbolArchivosQuery }),
  exploradorController.arbol,
);

archivosRouter.get(
  '/:id',
  authorize('archivos', 'lectura'),
  validate({ params: archivoIdParams }),
  archivosController.descargar,
);
