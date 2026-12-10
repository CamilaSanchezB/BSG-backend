/** Capa de datos de `datos_empresa` (fila unica, id = 1). */
import { query } from '../config/db.js';

export type CondicionIva =
  | 'responsable inscripto'
  | 'monotributista'
  | 'consumidor final'
  | 'exento';

export interface DatosEmpresa {
  razonSocial: string;
  cuit: string | null;
  domicilioComercial: string | null;
  condicionIva: CondicionIva | null;
  ingresosBrutos: string | null;
  /** `AAAA-MM-DD`, sin hora ni zona. */
  fechaInicioActividades: string | null;
  fechaActualizacion: string;
}

interface FilaEmpresa {
  razon_social: string;
  cuit: string | null;
  domicilio_comercial: string | null;
  condicion_iva: CondicionIva | null;
  ingresos_brutos: string | null;
  fecha_inicio_actividades: string | null;
  fecha_actualizacion: Date;
}

function mapear(f: FilaEmpresa): DatosEmpresa {
  return {
    razonSocial: f.razon_social,
    cuit: f.cuit,
    domicilioComercial: f.domicilio_comercial,
    condicionIva: f.condicion_iva,
    ingresosBrutos: f.ingresos_brutos,
    fechaInicioActividades: f.fecha_inicio_actividades,
    fechaActualizacion: f.fecha_actualizacion.toISOString(),
  };
}

export const configuracionEmpresaRepository = {
  async obtener(): Promise<DatosEmpresa> {
    const { rows } = await query<FilaEmpresa>(
      `SELECT razon_social,
              cuit,
              domicilio_comercial,
              condicion_iva::text AS condicion_iva,
              ingresos_brutos,
              to_char(fecha_inicio_actividades, 'YYYY-MM-DD') AS fecha_inicio_actividades,
              date_trunc('milliseconds', fecha_actualizacion) AS fecha_actualizacion
         FROM datos_empresa
        WHERE id = 1`,
    );

    const f = rows[0];
    if (!f) {
      throw new Error('No existe la fila de datos_empresa (id = 1)');
    }
    return mapear(f);
  },

  async actualizar(cambios: {
    razonSocial?: string | undefined;
    cuit?: string | null | undefined;
    domicilioComercial?: string | null | undefined;
    condicionIva?: CondicionIva | null | undefined;
    ingresosBrutos?: string | null | undefined;
    fechaInicioActividades?: string | null | undefined;
    fechaActualizacionEsperada?: string | undefined;
  }): Promise<boolean> {
    const tocaCuit = cambios.cuit !== undefined;
    const tocaDomicilio = cambios.domicilioComercial !== undefined;
    const tocaIva = cambios.condicionIva !== undefined;
    const tocaIibb = cambios.ingresosBrutos !== undefined;
    const tocaInicio = cambios.fechaInicioActividades !== undefined;

    const { rowCount } = await query(
      `UPDATE datos_empresa
          SET razon_social             = coalesce($1, razon_social),
              cuit                     = CASE WHEN $2::boolean THEN $3::varchar ELSE cuit END,
              domicilio_comercial      = CASE WHEN $4::boolean THEN $5::text ELSE domicilio_comercial END,
              condicion_iva            = CASE WHEN $6::boolean THEN $7::condicion_iva ELSE condicion_iva END,
              ingresos_brutos          = CASE WHEN $8::boolean THEN $9::varchar ELSE ingresos_brutos END,
              fecha_inicio_actividades = CASE WHEN $10::boolean THEN $11::date ELSE fecha_inicio_actividades END
        WHERE id = 1
          AND ($12::timestamptz IS NULL
               OR date_trunc('milliseconds', fecha_actualizacion)
                  = date_trunc('milliseconds', $12::timestamptz))`,
      [
        cambios.razonSocial ?? null,
        tocaCuit,
        tocaCuit ? cambios.cuit : null,
        tocaDomicilio,
        tocaDomicilio ? cambios.domicilioComercial : null,
        tocaIva,
        tocaIva ? cambios.condicionIva : null,
        tocaIibb,
        tocaIibb ? cambios.ingresosBrutos : null,
        tocaInicio,
        tocaInicio ? cambios.fechaInicioActividades : null,
        cambios.fechaActualizacionEsperada ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },
};
