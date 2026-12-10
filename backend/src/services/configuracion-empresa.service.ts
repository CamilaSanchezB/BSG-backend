/** Servicio de datos fiscales de la empresa emisora. */
import {
  configuracionEmpresaRepository,
  type CondicionIva,
  type DatosEmpresa,
} from '../repositories/configuracion-empresa.repository.js';
import { ConflictError } from '../utils/errors.js';
import { auditar } from '../utils/audit.js';
import type { UsuarioAutenticado } from '../types/auth.js';

interface Contexto {
  ip?: string | undefined;
  requestId: string;
}

export const configuracionEmpresaService = {
  async obtener(): Promise<DatosEmpresa> {
    return configuracionEmpresaRepository.obtener();
  },

  async actualizar(
    actor: UsuarioAutenticado,
    entrada: {
      razonSocial?: string | undefined;
      cuit?: string | null | undefined;
      domicilioComercial?: string | null | undefined;
      condicionIva?: CondicionIva | null | undefined;
      ingresosBrutos?: string | null | undefined;
      fechaInicioActividades?: string | null | undefined;
      fechaActualizacion?: string | undefined;
    },
    contexto: Contexto,
  ): Promise<DatosEmpresa> {
    const aplicado = await configuracionEmpresaRepository.actualizar({
      razonSocial: entrada.razonSocial,
      cuit: entrada.cuit,
      domicilioComercial: entrada.domicilioComercial,
      condicionIva: entrada.condicionIva,
      ingresosBrutos: entrada.ingresosBrutos,
      fechaInicioActividades: entrada.fechaInicioActividades,
      fechaActualizacionEsperada: entrada.fechaActualizacion,
    });

    if (!aplicado) {
      throw new ConflictError(
        'Los datos de la empresa fueron modificados por otra persona. Recarga y volve a intentar.',
      );
    }

    const despues = await configuracionEmpresaRepository.obtener();

    auditar({
      accion: 'registro.modificado',
      idUsuario: actor.idUsuario,
      entidad: 'datos_empresa',
      idEntidad: '1',
      resultado: 'exito',
      ip: contexto.ip,
      requestId: contexto.requestId,
      metadatos: {
        razonSocial: despues.razonSocial,
        cuit: despues.cuit,
        condicionIva: despues.condicionIva,
      },
    });

    return despues;
  },
};
