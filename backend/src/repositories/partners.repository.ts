/**
 * Capa de datos de partners.
 *
 * Mismo criterio que tickets: el filtro de alcance va DENTRO del SQL
 * (ISO 27001 A.8.3). Para un usuario de cliente este listado devuelve solo
 * su propio partner, asi el frontend usa un unico selector para los dos
 * tipos de usuario sin ramificar el formulario.
 */
import { query } from '../config/db.js';

export interface PartnerOpcion {
  /** Se llama idCliente y no idPartner a proposito: es exactamente el valor
   *  que espera `POST /tickets` en su campo `idCliente`. El campo que se
   *  recibe es el campo que se manda. */
  idCliente: string;
  nombre: string;
  codigo: string;
}

export interface FiltroPartners {
  /** Vacio = usuario interno, ve todos. */
  partnersHabilitados: string[];
  busqueda?: string | undefined;
  clasificacion: 'cliente' | 'proveedor';
  limite: number;
  desplazamiento: number;
}

/**
 * Neutraliza los comodines de LIKE en el texto que escribe el usuario.
 * Sin esto, buscar "%" lista todo y "_" actua como comodin de un caracter:
 * no es una vulnerabilidad (la consulta va parametrizada) pero da
 * resultados que el usuario no pidio.
 */
function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

export const partnersRepository = {
  async listar(
    filtro: FiltroPartners,
  ): Promise<{ total: number; items: PartnerOpcion[] }> {
    const alcance = filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null;
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;

    const { rows } = await query<{
      total: string;
      id_partner: string;
      razon_social: string;
      codigo: string;
    }>(
      `SELECT count(*) OVER () AS total,
              p.id_partner,
              p.razon_social,
              p.codigo
         FROM partners p
        WHERE p.activo
          AND ($1::uuid[] IS NULL OR p.id_partner = ANY($1::uuid[]))
          AND p.clasificacion = $2::clasificacion_partner
          AND ($3::text IS NULL
               OR p.razon_social ILIKE $3 ESCAPE '\\'
               OR p.codigo       ILIKE $3 ESCAPE '\\')
        ORDER BY p.razon_social
        LIMIT $4 OFFSET $5`,
      [alcance, filtro.clasificacion, patron, filtro.limite, filtro.desplazamiento],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idCliente: f.id_partner,
        nombre: f.razon_social,
        codigo: f.codigo,
      })),
    };
  },
};
