/**
 * Capa de datos de partners.
 *
 * Mismo criterio que tickets: el filtro de alcance va DENTRO del SQL
 * (ISO 27001 A.8.3). Un usuario habilitado sobre un partner no puede leer
 * otro ni conociendo su UUID.
 */
import { query } from '../config/db.js';
import type { DefinicionCampo } from '../schemas/tipos-partners.schema.js';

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
  clasificacion: string;
  idTipoPartner: string;
  tipo: string;
  activo: boolean;
  potencial: boolean;
  generaFacturaRecurrente: boolean;
  proximaFacturacion: string | null;
  /** Lista de precios por defecto asignada al partner. */
  listaPrecio: ListaPrecioDePartner;
}

export interface ContactoDisponible {
  idUsuarioContacto: string;
  idUsuario: string;
  nombre: string;
  email: string;
}

export interface PartnerDetalle extends PartnerOpcion {
  tipoCodigo: string;
  esquemaCampos: DefinicionCampo[];
  detalle: Record<string, unknown>;
  ultimaFacturacion: string | null;
  cuit: string | null;
  telefono: string | null;
  mail: string | null;
  condicionIva: string | null;
  origen: string | null;
  /** Contacto principal, si hay uno designado. */
  contacto: { idUsuarioContacto: string; nombre: string; email: string } | null;
  /** Usuarios de cliente activos vinculados a este partner (elegibles como contacto principal). */
  contactosDisponibles: ContactoDisponible[];
  fechaAlta: string;
  fechaBaja: string | null;
}

export interface FiltroPartners {
  /** Vacio = usuario interno, ve todos. */
  partnersHabilitados: string[];
  busqueda?: string | undefined;
  clasificacion: 'cliente' | 'proveedor';
  activo: boolean | 'todos';
  idTipoPartner?: string | undefined;
  limite: number;
  desplazamiento: number;
}

function escaparLike(texto: string): string {
  return texto.replace(/([\\%_])/g, '\\$1');
}

export const partnersRepository = {
  async listar(
    filtro: FiltroPartners,
  ): Promise<{ total: number; items: PartnerOpcion[] }> {
    const alcance = filtro.partnersHabilitados.length > 0 ? filtro.partnersHabilitados : null;
    const patron = filtro.busqueda ? `%${escaparLike(filtro.busqueda)}%` : null;
    const activoFiltro = filtro.activo === 'todos' ? null : filtro.activo;

    const { rows } = await query<{
      total: string;
      id_partner: string;
      razon_social: string;
      codigo: string;
      clasificacion: string;
      id_tipo_partner: string;
      tipo: string;
      activo: boolean;
      potencial: boolean;
      genera_factura_recurrente: boolean;
      proxima_facturacion: string | null;
      id_lista_precio: string;
      lista_codigo: string;
      lista_descripcion: string;
    }>(
      `SELECT count(*) OVER () AS total,
              p.id_partner,
              p.razon_social,
              p.codigo,
              p.clasificacion::text AS clasificacion,
              tp.id_tipo_partner,
              tp.descripcion        AS tipo,
              p.activo,
              p.potencial,
              tp.genera_factura_recurrente,
              to_char(p.proxima_facturacion, 'YYYY-MM-DD') AS proxima_facturacion,
              lp.id_lista_precio,
              lp.codigo             AS lista_codigo,
              lp.descripcion        AS lista_descripcion
         FROM partners p
         JOIN tipos_partners tp ON tp.id_tipo_partner = p.id_tipo_partner
         JOIN listas_precios lp ON lp.id_lista_precio = p.id_lista_precio
        WHERE ($1::uuid[] IS NULL OR p.id_partner = ANY($1::uuid[]))
          AND p.clasificacion = $2::clasificacion_partner
          AND ($3::boolean IS NULL OR p.activo = $3)
          AND ($4::uuid IS NULL OR p.id_tipo_partner = $4)
          AND ($5::text IS NULL
               OR p.razon_social ILIKE $5 ESCAPE '\\'
               OR p.codigo       ILIKE $5 ESCAPE '\\')
        ORDER BY p.razon_social
        LIMIT $6 OFFSET $7`,
      [
        alcance,
        filtro.clasificacion,
        activoFiltro,
        filtro.idTipoPartner ?? null,
        patron,
        filtro.limite,
        filtro.desplazamiento,
      ],
    );

    return {
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map((f) => ({
        idCliente: f.id_partner,
        nombre: f.razon_social,
        codigo: f.codigo,
        clasificacion: f.clasificacion,
        idTipoPartner: f.id_tipo_partner,
        tipo: f.tipo,
        activo: f.activo,
        potencial: f.potencial,
        generaFacturaRecurrente: f.genera_factura_recurrente,
        proximaFacturacion: f.proxima_facturacion,
        listaPrecio: {
          idListaPrecio: f.id_lista_precio,
          codigo: f.lista_codigo,
          descripcion: f.lista_descripcion,
        },
      })),
    };
  },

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
      id_tipo_partner: string;
      tipo: string;
      tipo_codigo: string;
      esquema_campos: DefinicionCampo[] | null;
      genera_factura_recurrente: boolean;
      detalle: Record<string, unknown> | null;
      proxima_facturacion: string | null;
      ultima_facturacion: string | null;
      activo: boolean;
      potencial: boolean;
      cuit: string | null;
      telefono: string | null;
      mail: string | null;
      condicion_iva: string | null;
      origen: string | null;
      id_usuario_contacto: string | null;
      contacto_nombre: string | null;
      contacto_email: string | null;
      contactos_disponibles: ContactoDisponible[] | null;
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
              tp.id_tipo_partner,
              tp.descripcion         AS tipo,
              tp.codigo              AS tipo_codigo,
              tp.esquema_campos,
              tp.genera_factura_recurrente,
              p.detalle,
              to_char(p.proxima_facturacion, 'YYYY-MM-DD') AS proxima_facturacion,
              to_char(p.ultima_facturacion, 'YYYY-MM-DD')  AS ultima_facturacion,
              p.activo,
              p.potencial,
              p.cuit,
              p.telefono,
              p.mail,
              p.condicion_iva::text  AS condicion_iva,
              p.origen,
              p.id_usuario_contacto,
              uc_u.nombre            AS contacto_nombre,
              uc_u.email             AS contacto_email,
              coalesce(
                (SELECT jsonb_agg(
                          jsonb_build_object(
                            'idUsuarioContacto', uc2.id_usuario_cliente,
                            'idUsuario',         u2.id_usuario,
                            'nombre',            u2.nombre,
                            'email',             u2.email
                          )
                          ORDER BY u2.nombre
                        )
                   FROM usuarios_clientes uc2
                   JOIN usuarios u2 ON u2.id_usuario = uc2.id_usuario
                  WHERE uc2.id_cliente = p.id_partner
                    AND uc2.activo
                    AND u2.activo),
                '[]'::jsonb
              ) AS contactos_disponibles,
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
      idTipoPartner: f.id_tipo_partner,
      tipo: f.tipo,
      tipoCodigo: f.tipo_codigo,
      esquemaCampos: Array.isArray(f.esquema_campos) ? f.esquema_campos : [],
      generaFacturaRecurrente: f.genera_factura_recurrente,
      detalle: f.detalle ?? {},
      proximaFacturacion: f.proxima_facturacion,
      ultimaFacturacion: f.ultima_facturacion,
      activo: f.activo,
      potencial: f.potencial,
      cuit: f.cuit,
      telefono: f.telefono,
      mail: f.mail,
      condicionIva: f.condicion_iva,
      origen: f.origen,
      contacto:
        f.id_usuario_contacto && f.contacto_nombre && f.contacto_email
          ? {
              idUsuarioContacto: f.id_usuario_contacto,
              nombre: f.contacto_nombre,
              email: f.contacto_email,
            }
          : null,
      contactosDisponibles: Array.isArray(f.contactos_disponibles) ? f.contactos_disponibles : [],
      fechaAlta: f.fecha_alta.toISOString(),
      fechaBaja: f.fecha_baja?.toISOString() ?? null,
    };
  },

  async codigoTomado(codigo: string, excepto?: string): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1
         FROM partners
        WHERE lower(codigo) = lower($1)
          AND ($2::uuid IS NULL OR id_partner <> $2)`,
      [codigo, excepto ?? null],
    );
    return (rowCount ?? 0) > 0;
  },

  async crear(datos: {
    codigo: string;
    razonSocial: string;
    clasificacion: 'cliente' | 'proveedor';
    idTipoPartner: string;
    idListaPrecio: string;
    cuit: string | null;
    telefono: string | null;
    mail: string | null;
    condicionIva: string | null;
    origen: string | null;
    potencial: boolean;
    detalle: Record<string, unknown>;
    proximaFacturacion: string | null;
  }): Promise<string> {
    const { rows } = await query<{ id_partner: string }>(
      `INSERT INTO partners
              (codigo, razon_social, clasificacion, id_tipo_partner, id_lista_precio,
               cuit, telefono, mail, condicion_iva, origen, potencial,
               detalle, proxima_facturacion)
       VALUES ($1, $2, $3::clasificacion_partner, $4, $5,
               $6, $7, $8, $9::condicion_iva, $10, $11,
               $12::jsonb, $13::date)
       RETURNING id_partner`,
      [
        datos.codigo,
        datos.razonSocial,
        datos.clasificacion,
        datos.idTipoPartner,
        datos.idListaPrecio,
        datos.cuit,
        datos.telefono,
        datos.mail,
        datos.condicionIva,
        datos.origen,
        datos.potencial,
        JSON.stringify(datos.detalle),
        datos.proximaFacturacion,
      ],
    );
    const f = rows[0];
    if (!f) throw new Error('INSERT de partner no devolvio fila');
    return f.id_partner;
  },

  async contactoPerteneceAPartner(
    idUsuarioContacto: string,
    idPartner: string,
  ): Promise<boolean> {
    const { rowCount } = await query(
      `SELECT 1
         FROM usuarios_clientes uc
         JOIN usuarios u ON u.id_usuario = uc.id_usuario
        WHERE uc.id_usuario_cliente = $1
          AND uc.id_cliente = $2
          AND uc.activo
          AND u.activo`,
      [idUsuarioContacto, idPartner],
    );
    return (rowCount ?? 0) > 0;
  },

  async actualizar(
    idPartner: string,
    cambios: {
      razonSocial?: string | undefined;
      idTipoPartner?: string | undefined;
      idListaPrecio?: string | undefined;
      cuit?: string | null | undefined;
      telefono?: string | null | undefined;
      mail?: string | null | undefined;
      condicionIva?: string | null | undefined;
      origen?: string | null | undefined;
      idUsuarioContacto?: string | null | undefined;
      potencial?: boolean | undefined;
      activo?: boolean | undefined;
      detalle?: Record<string, unknown> | undefined;
      proximaFacturacion?: string | null | undefined;
    },
  ): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE partners
          SET razon_social        = coalesce($2, razon_social),
              id_tipo_partner     = coalesce($3, id_tipo_partner),
              id_lista_precio     = coalesce($4, id_lista_precio),
              cuit                = CASE WHEN $5::boolean THEN $6 ELSE cuit END,
              telefono            = CASE WHEN $7::boolean THEN $8 ELSE telefono END,
              mail                = CASE WHEN $9::boolean THEN $10 ELSE mail END,
              condicion_iva       = CASE WHEN $11::boolean THEN $12::condicion_iva ELSE condicion_iva END,
              origen              = CASE WHEN $13::boolean THEN $14 ELSE origen END,
              id_usuario_contacto = CASE WHEN $15::boolean THEN $16::uuid ELSE id_usuario_contacto END,
              potencial           = coalesce($17, potencial),
              activo              = coalesce($18, activo),
              fecha_baja          = CASE
                                      WHEN $18::boolean IS NULL THEN fecha_baja
                                      WHEN $18::boolean THEN NULL
                                      ELSE coalesce(fecha_baja, now())
                                    END,
              detalle             = CASE WHEN $19::boolean THEN $20::jsonb ELSE detalle END,
              proxima_facturacion = CASE WHEN $21::boolean THEN $22::date ELSE proxima_facturacion END
        WHERE id_partner = $1`,
      [
        idPartner,
        cambios.razonSocial ?? null,
        cambios.idTipoPartner ?? null,
        cambios.idListaPrecio ?? null,
        cambios.cuit !== undefined,
        cambios.cuit ?? null,
        cambios.telefono !== undefined,
        cambios.telefono ?? null,
        cambios.mail !== undefined,
        cambios.mail ?? null,
        cambios.condicionIva !== undefined,
        cambios.condicionIva ?? null,
        cambios.origen !== undefined,
        cambios.origen ?? null,
        cambios.idUsuarioContacto !== undefined,
        cambios.idUsuarioContacto ?? null,
        cambios.potencial ?? null,
        cambios.activo ?? null,
        cambios.detalle !== undefined,
        cambios.detalle !== undefined ? JSON.stringify(cambios.detalle) : '{}',
        cambios.proximaFacturacion !== undefined,
        cambios.proximaFacturacion ?? null,
      ],
    );
    return (rowCount ?? 0) > 0;
  },
};
