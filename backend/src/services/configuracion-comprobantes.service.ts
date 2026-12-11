/**
 * Servicio de la configuracion de comprobantes.
 *
 * Dos catalogos y dos reglas que valen la pena nombrar:
 *
 *   * apagar `letraPorOmision` tiene que apagar tambien `letraFija`, porque
 *     una letra fija sin letra no significa nada (y el CHECK de la base lo
 *     rechaza; aca se traduce a un 400 con campo en vez de un 500);
 *   * `proximoNumero` solo puede quedar por encima del ultimo numero ya
 *     emitido de la serie. Fijarlo en uno ya usado no es un dato mal formado
 *     sino un conflicto con lo que ya salio impreso, asi que es 409.
 */
import {
  configuracionComprobantesRepository,
  type SerieComprobante,
  type TipoComprobante,
} from '../repositories/configuracion-comprobantes.repository.js';
import { etiquetaSerie } from '../repositories/comprobantes.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { CampoInvalido } from '../middlewares/validate.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

export const configuracionComprobantesService = {
  async listarTipos(): Promise<{ items: TipoComprobante[] }> {
    return { items: await configuracionComprobantesRepository.listarTipos() };
  },

  async actualizarTipo(
    actor: UsuarioAutenticado,
    tipo: string,
    entrada: {
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      letraPorOmision?: string | null | undefined;
      letraFija?: boolean | undefined;
      puntoVentaPorOmision?: string | null | undefined;
      porcentajeIvaPorOmision?: number | null | undefined;
      plazoVencimientoDias?: number | null | undefined;
      loNumeraElSistema?: boolean | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<TipoComprobante> {
    const antes = await configuracionComprobantesRepository.obtenerTipo(tipo);
    if (!antes) throw new NotFoundError('Tipo de comprobante no encontrado');

    /* Estado que va a quedar, mezclando lo que llega con lo que ya habia: la
       coherencia hay que evaluarla sobre el resultado, no sobre el cambio. */
    const letraFinal =
      entrada.letraPorOmision !== undefined ? entrada.letraPorOmision : antes.letraPorOmision;
    const fijaFinal = entrada.letraFija !== undefined ? entrada.letraFija : antes.letraFija;

    if (fijaFinal && letraFinal === null) {
      const campos: CampoInvalido[] = [
        {
          campo: 'letraFija',
          codigo: 'invalido',
          problema: 'no se puede fijar la letra sin indicar cual',
        },
      ];
      throw new BadRequestError('Datos de entrada invalidos', campos);
    }

    const aplicado = await configuracionComprobantesRepository.actualizarTipo(tipo, {
      ...entrada,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'La configuracion fue modificada por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await configuracionComprobantesRepository.obtenerTipo(tipo);
    if (!despues) throw new NotFoundError('Tipo de comprobante no encontrado');

    auditar({
      accion: 'config.modificada',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_comprobantes',
      idEntidad: tipo,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        tipo,
        ...(entrada.descripcion !== undefined
          ? { descripcionDesde: antes.descripcion, descripcionHacia: despues.descripcion }
          : {}),
        ...(entrada.activo !== undefined
          ? { activoDesde: antes.activo, activoHacia: despues.activo }
          : {}),
        /* El cambio mas consecuente de esta pantalla: a partir de aca el alta
           deja de pedir el numero, o vuelve a pedirlo. */
        ...(entrada.loNumeraElSistema !== undefined
          ? {
              loNumeraElSistemaDesde: antes.loNumeraElSistema,
              loNumeraElSistemaHacia: despues.loNumeraElSistema,
            }
          : {}),
        ...(entrada.letraPorOmision !== undefined || entrada.letraFija !== undefined
          ? {
              letraDesde: `${antes.letraPorOmision ?? '-'}${antes.letraFija ? ' (fija)' : ''}`,
              letraHacia: `${despues.letraPorOmision ?? '-'}${despues.letraFija ? ' (fija)' : ''}`,
            }
          : {}),
      },
    });

    return despues;
  },

  async listarSeries(): Promise<{ items: SerieComprobante[] }> {
    return { items: await configuracionComprobantesRepository.listarSeries() };
  },

  async actualizarSerie(
    actor: UsuarioAutenticado,
    idSerie: string,
    entrada: {
      proximoNumero?: number | undefined;
      activa?: boolean | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<SerieComprobante> {
    const antes = await configuracionComprobantesRepository.obtenerSerie(idSerie);
    if (!antes) throw new NotFoundError('Serie de numeracion no encontrada');

    if (entrada.proximoNumero !== undefined) {
      const maximo = await configuracionComprobantesRepository.maxNumeroEmitido(antes);

      /* 409 y no 400: el valor esta bien formado y en rango, lo que falla es
         contra el estado de lo ya emitido. El mensaje nombra el numero que
         obliga, que es lo que la persona necesita para corregir.

         Notar que la regla es contra el ULTIMO EMITIDO, no contra el proximo
         actual: bajar de 15000 a 1500 esta permitido si no se emitio nada en
         el medio, que es justo el caso de quien se equivoco al tipear. */
      if (maximo !== null && entrada.proximoNumero <= maximo) {
        throw new ConflictError(
          `La serie ${etiquetaSerie(antes)} ya emitio el numero ` +
            `${String(maximo).padStart(8, '0')}: el proximo tiene que ser mayor que ese.`,
        );
      }
    }

    const aplicado = await configuracionComprobantesRepository.actualizarSerie(idSerie, {
      ...entrada,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'La serie fue modificada por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await configuracionComprobantesRepository.obtenerSerie(idSerie);
    if (!despues) throw new NotFoundError('Serie de numeracion no encontrada');

    auditar({
      accion: 'config.modificada',
      idUsuario: actor.idUsuario,
      entidad: 'series_comprobantes',
      idEntidad: idSerie,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        serie: etiquetaSerie(antes),
        ...(entrada.proximoNumero !== undefined
          ? { proximoDesde: antes.proximoNumero, proximoHacia: despues.proximoNumero }
          : {}),
        ...(entrada.activa !== undefined
          ? { activaDesde: antes.activa, activaHacia: despues.activa }
          : {}),
      },
    });

    return despues;
  },
};
