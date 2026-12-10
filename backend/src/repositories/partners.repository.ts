/**
 * Capa de datos de partners.
 *
 * Mismo criterio que tickets: el filtro de alcance va DENTRO del SQL
 * (ISO 27001 A.8.3). Un usuario habilitado sobre un partner no puede leer
 * otro ni conociendo su UUID.
 */
import { query } from '../config/db.js';

export interface ListaPrecioDePartner {
  idListaPrecio: string;
  codigo: string;
  descripcion: string;
}

export interface PartnerOpcion {
  /** Se llama idCliente y no idPartner a proposito: es exactamente el valor
   *  que espera `POST /tickets` en su campo `idCliente`. El campo que se
   *  recibe es el campo que se manda. */
  idCliente: string;
  nombre: string;
  codigo: string;
  /** Lista de precios por defecto asignada al partner. */
  listaPrecio: ListaPrecioDePartner;
}

export interface PartnerDetalle extends PartnerOpcion {
  clasificacion: string;
  tipo: string;
  activo: boolean;
  potencial: boolean;
  cuit: string | null;
  telefono: string | null;
  mail: string | null;
  condicionIva: string | null;
  origen: string | null;
  /** Contacto principal, si hay uno designado. */
  contacto: { nombre: string; email: string } | null;
  fechaAlta: string;
  fechaBaja: string | null;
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
      id_lista_precio: string;
      lista_codigo: string;
      lista_descripcion: string;
    }>(
      `SELECT count(*) OVER () AS total,
              p.id_partner,
              p.razon_social,
              p.codigo,
              lp.id_lista_precio,
              lp.codigo          AS lista_codigo,
              lp.descripcion     AS lista_descripcion
         FROM partners p
         JOIN listas_precios lp ON lp.id_lista_precio = p.id_lista_precio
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
        listaPrecio: {
          idListaPrecio: f.id_lista_precio,
          codigo: f.lista_codigo,
          descripcion: f.lista_descripcion,
        },
      })),
    };
  },

  /**
   * Detalle por id. Devuelve null tanto si no existe como si esta fuera del
   * alcance del usuario, para que el servicio responda 404 en los dos casos
   * y no revele la existencia de un partner ajeno.
   *
   * A diferencia del listado, NO filtra por `activo`: el detalle de un
   * partner dado de baja tiene que poder consultarse (un ticket viejo puede
   * apuntar a el).
   */
  async obtenerPorId(
    idPartner: string,
    partnersHabilitados: string[],
  ): Promise<PartnerDetalle | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rows } = await query<{
      id_partner: string;
      razon_social: string;
      codigo: string;
      id_lista_precio: string;
      lista_codigo: string;
      lista_descripcion: string;
      clasificacion: string;
      tipo: string;
      activo: boolean;
      potencial: boolean;
      cuit: string | null;
      telefono: string | null;
      mail: string | null;
      condicion_iva: string | null;
      origen: string | null;
      contacto_nombre: string | null;
      contacto_email: string | null;
      fecha_alta: Date;
      fecha_baja: Date | null;
    }>(
      `SELECT p.id_partner,
              p.razon_social,
              p.codigo,
              lp.id_lista_precio,
              lp.codigo              AS lista_codigo,
              lp.descripcion         AS lista_descripcion,
              p.clasificacion::text  AS clasificacion,
              tp.descripcion         AS tipo,
              p.activo,
              p.potencial,
              p.cuit,
              p.telefono,
              p.mail,
              p.condicion_iva::text  AS condicion_iva,
              p.origen,
              uc_u.nombre            AS contacto_nombre,
              uc_u.email             AS contacto_email,
              p.fecha_alta,
              p.fecha_baja
         FROM partners p
         JOIN tipos_partners tp         ON tp.id_tipo_partner = p.id_tipo_partner
         JOIN listas_precios lp         ON lp.id_lista_precio = p.id_lista_precio
         LEFT JOIN usuarios_clientes uc ON uc.id_usuario_cliente = p.id_usuario_contacto
         LEFT JOIN usuarios uc_u        ON uc_u.id_usuario = uc.id_usuario
        WHERE p.id_partner = $1
          AND ($2::uuid[] IS NULL OR p.id_partner = ANY($2::uuid[]))`,
      [idPartner, alcance],
    );

    const f = rows[0];
    if (!f) return null;

    return {
      idCliente: f.id_partner,
      nombre: f.razon_social,
      codigo: f.codigo,
      listaPrecio: {
        idListaPrecio: f.id_lista_precio,
        codigo: f.lista_codigo,
        descripcion: f.lista_descripcion,
      },
      clasificacion: f.clasificacion,
      tipo: f.tipo,
      activo: f.activo,
      potencial: f.potencial,
      cuit: f.cuit,
      telefono: f.telefono,
      mail: f.mail,
      condicionIva: f.condicion_iva,
      origen: f.origen,
      contacto:
        f.contacto_nombre && f.contacto_email
          ? { nombre: f.contacto_nombre, email: f.contacto_email }
          : null,
      fechaAlta: f.fecha_alta.toISOString(),
      fechaBaja: f.fecha_baja?.toISOString() ?? null,
    };
  },

  async actualizarListaPrecio(idPartner: string, idListaPrecio: string): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE partners
          SET id_lista_precio = $2
        WHERE id_partner = $1`,
      [idPartner, idListaPrecio],
    );
    return (rowCount ?? 0) > 0;
  },
};
