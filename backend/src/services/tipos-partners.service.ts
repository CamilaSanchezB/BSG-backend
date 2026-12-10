/**
 * Servicio del ABM de tipos de partners.
 */
import {
  tiposPartnersRepository,
  type TipoPartner,
} from '../repositories/tipos-partners.repository.js';
import type { DefinicionCampo } from '../schemas/tipos-partners.schema.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

function validarEsquemaFacturacionRecurrente(
  generaFacturaRecurrente: boolean,
  esquemaCampos: DefinicionCampo[],
): void {
  if (!generaFacturaRecurrente) return;

  const tieneFrecuencia = esquemaCampos.some((c) => c.tipo === 'frecuencia');
  const tieneFecha = esquemaCampos.some((c) => c.tipo === 'fecha');
  const tieneServicios = esquemaCampos.some((c) => c.tipo === 'servicios');

  const faltantes: string[] = [];
  if (!tieneFrecuencia) faltantes.push('frecuencia');
  if (!tieneFecha) faltantes.push('fecha (inicio de servicio)');
  if (!tieneServicios) faltantes.push('servicios suscriptos');

  if (faltantes.length > 0) {
    throw new BadRequestError(
      `Un tipo con facturacion recurrente debe definir campos de tipo: ${faltantes.join(', ')}`,
      [
        {
          campo: 'esquemaCampos',
          codigo: 'invalido',
          problema: `faltan campos obligatorios para facturacion recurrente: ${faltantes.join(', ')}`,
        },
      ],
    );
  }
}

export const tiposPartnersService = {
  async listar(soloActivos?: boolean): Promise<{ items: TipoPartner[] }> {
    return { items: await tiposPartnersRepository.listar(soloActivos) };
  },

  async obtener(idTipoPartner: string): Promise<TipoPartner> {
    const tipo = await tiposPartnersRepository.obtenerPorId(idTipoPartner);
    if (!tipo) throw new NotFoundError('Tipo de partner no encontrado');
    return tipo;
  },

  async crear(
    actor: UsuarioAutenticado,
    entrada: {
      codigo: string;
      descripcion: string;
      activo: boolean;
      generaFacturaRecurrente: boolean;
      esquemaCampos: DefinicionCampo[];
    },
    contexto: Contexto,
  ): Promise<TipoPartner> {
    if (await tiposPartnersRepository.codigoTomado(entrada.codigo)) {
      throw new ConflictError(`Ya existe un tipo de partner con el codigo "${entrada.codigo}"`);
    }

    validarEsquemaFacturacionRecurrente(entrada.generaFacturaRecurrente, entrada.esquemaCampos);

    const idTipoPartner = await tiposPartnersRepository.crear(entrada);
    const creado = await this.obtener(idTipoPartner);

    auditar({
      accion: 'registro.creado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_partners',
      idEntidad: idTipoPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: creado.codigo,
        generaFacturaRecurrente: creado.generaFacturaRecurrente,
        cantidadCampos: creado.esquemaCampos.length,
      },
    });

    return creado;
  },

  async actualizar(
    actor: UsuarioAutenticado,
    idTipoPartner: string,
    entrada: {
      codigo?: string | undefined;
      descripcion?: string | undefined;
      activo?: boolean | undefined;
      generaFacturaRecurrente?: boolean | undefined;
      esquemaCampos?: DefinicionCampo[] | undefined;
    },
    contexto: Contexto,
  ): Promise<TipoPartner> {
    const antes = await tiposPartnersRepository.obtenerPorId(idTipoPartner);
    if (!antes) throw new NotFoundError('Tipo de partner no encontrado');

    if (entrada.codigo !== undefined && (await tiposPartnersRepository.codigoTomado(entrada.codigo, idTipoPartner))) {
      throw new ConflictError(`Ya existe un tipo de partner con el codigo "${entrada.codigo}"`);
    }

    const generaFinal = entrada.generaFacturaRecurrente ?? antes.generaFacturaRecurrente;
    const esquemaFinal = entrada.esquemaCampos ?? antes.esquemaCampos;
    validarEsquemaFacturacionRecurrente(generaFinal, esquemaFinal);

    await tiposPartnersRepository.actualizar(idTipoPartner, entrada);
    const despues = await this.obtener(idTipoPartner);

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_partners',
      idEntidad: idTipoPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        codigo: despues.codigo,
        generaFacturaRecurrente: despues.generaFacturaRecurrente,
        cantidadCampos: despues.esquemaCampos.length,
      },
    });

    return despues;
  },

  async eliminar(
    actor: UsuarioAutenticado,
    idTipoPartner: string,
    contexto: Contexto,
  ): Promise<void> {
    const tipo = await tiposPartnersRepository.obtenerPorId(idTipoPartner);
    if (!tipo) throw new NotFoundError('Tipo de partner no encontrado');

    if (tipo.cantidadPartners > 0) {
      throw new ConflictError(
        `No se puede eliminar el tipo "${tipo.descripcion}" porque tiene ${tipo.cantidadPartners} partner(s) asignado(s). Desactivalo o reasignalos primero.`,
      );
    }

    await tiposPartnersRepository.eliminar(idTipoPartner);

    auditar({
      accion: 'registro.eliminado',
      idUsuario: actor.idUsuario,
      entidad: 'tipos_partners',
      idEntidad: idTipoPartner,
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: { codigo: tipo.codigo, descripcion: tipo.descripcion },
    });
  },
};
