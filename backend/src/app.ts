/**
 * Construccion de la aplicacion Express.
 *
 * El orden de los middlewares no es estetico, es de seguridad:
 *   1. contexto de peticion   (para que todo lo que siga pueda correlacionar)
 *   2. cabeceras de seguridad (antes de que se pueda emitir cualquier cuerpo)
 *   3. CORS                   (rechaza el origen antes de gastar trabajo)
 *   4. limite de tasa         (antes de parsear cuerpos grandes)
 *   5. parseo del cuerpo      (con limite de tamano)
 *   6. logging de accesos
 *   7. rutas
 *   8. 404 y manejador de errores (siempre al final)
 */
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';

import { env, isProduction } from './config/env.js';
import { logger } from './utils/logger.js';
import { apiRouter } from './routes/index.js';
import { requestContext } from './middlewares/request-context.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';
import { ForbiddenError } from './utils/errors.js';
import { limitadorGeneral } from './middlewares/rate-limit.js';

export function crearApp(): Express {
  const app = express();

  /* Sin esto, Express no lee X-Forwarded-For y req.ip seria la IP del proxy:
     la auditoria registraria siempre la misma IP. El valor debe coincidir con
     la cantidad real de proxies delante; confiar de mas permite falsear la IP. */
  app.set('trust proxy', isProduction ? 1 : false);

  /* No anunciar el framework: no cambia la seguridad real pero quita una
     pista gratis del inventario tecnologico (A.8.28). */
  app.disable('x-powered-by');

  app.use(requestContext);

  /* A.8.24 / A.8.28. La API no sirve HTML, asi que la CSP puede ser maxima:
     se niega todo. El frontend tiene su propia CSP (ver next.config). */
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      /* HSTS un ano, con subdominios. Solo tiene efecto sobre HTTPS. */
      hsts: isProduction
        ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
        : false,
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  /* Lista blanca explicita de origenes. Con credentials:true el navegador
     exige un origen concreto: "*" no es valido, y esta bien que no lo sea. */
  app.use(
    cors({
      origin: (origen, cb) => {
        /* Sin cabecera Origin: curl, health checks, server-to-server. Se
           permite porque CORS protege al navegador, no al servidor. */
        if (!origen) return cb(null, true);
        if (env.CORS_ORIGINS.includes(origen)) return cb(null, true);
        /* ForbiddenError y no un Error pelado: un origen no permitido es una
           condicion esperada, no una falla del servidor. Con Error comun el
           manejador lo clasificaba como error no controlado y devolvia 500,
           que ademas dispararia alertas por algo rutinario. */
        cb(new ForbiddenError('Origen no permitido por CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );

  app.use(limitadorGeneral);

  /* Limite de 1 MB: un cuerpo sin tope es una denegacion de servicio trivial
     (A.8.6). Los adjuntos van por un endpoint propio con su propio limite. */
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  /* Log de accesos. A.8.15: queda el requestId, el metodo, la ruta, el codigo
     y la latencia. Las cabeceras sensibles las redacta el logger. */
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as { requestId?: string }).requestId ?? 'sin-id',
      /* 4xx en warn, 5xx en error, el resto en info: asi un grep por error
         devuelve solo fallas reales del servidor. */
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
