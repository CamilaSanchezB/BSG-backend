/**
 * Capa de datos del modulo de control de activos.
 *
 * Todas las consultas son parametrizadas y aplican el alcance de
 * `partnersHabilitados` cuando el usuario pertenece a un cliente externo.
 */
import type { PoolClient } from 'pg';

import { query } from '../config/db.js';
import type {
  CONDICIONES_ACTIVO,
  ESTADOS_ACTIVO,
  ESTADOS_MANTENIMIENTO,
  MODOS_QR,
  MONEDAS_ACTIVO,
  PRIORIDADES_MANTENIMIENTO,
  TIPOS_IMPUTACION,
  TIPOS_MANTENIMIENTO,
} from '../schemas/activos.schema.js';

export type EstadoActivo = (typeof ESTADOS_ACTIVO)[number];
export type CondicionActivo = (typeof CONDICIONES_ACTIVO)[number];
export type ModoQr = (typeof MODOS_QR)[number];
export type TipoMantenimiento = (typeof TIPOS_MANTENIMIENTO)[number];
export type EstadoMantenimiento = (typeof ESTADOS_MANTENIMIENTO)[number];
export type PrioridadMantenimiento = (typeof PRIORIDADES_MANTENIMIENTO)[number];
export type TipoImputacion = (typeof TIPOS_IMPUTACION)[number];
export type MonedaActivo = (typeof MONEDAS_ACTIVO)[number];

export interface CategoriaActivo {
  idCategoria: string;
  nombre: string;
  prefijo: string;
  descripcion: string | null;
  color: string;
  activa: boolean;
  orden: number;
}

export interface UbicacionActivo {
  idUbicacion: string;
  nombre: string;
  codigo: string | null;
  direccion: string | null;
  idPartner: string | null;
  partnerNombre: string | null;
  descripcion: string | null;
  activa: boolean;
}

export interface ConfiguracionQrPartner {
  idConfiguracion: string;
  idPartner: string | null;
  partnerCodigo: string | null;
  partnerNombre: string | null;
  esDefaultBasalto: boolean;
  modoDefault: ModoQr;
  textoSuperior: string | null;
  textoInferior: string | null;
  mostrarCodigo: boolean;
  mostrarNombre: boolean;
  idArchivoLogo: string | null;
  fechaActualizacion: string;
}

export interface ConfiguracionQrResuelta {
  modo: ModoQr;
  textoSuperior: string;
  textoInferior: string | null;
  mostrarCodigo: boolean;
  mostrarNombre: boolean;
  idArchivoLogo: string | null;
  usarLogoBasalto: boolean;
  origen: 'activo' | 'partner' | 'basalto';
}

export type CategoriaArchivoActivo = 'foto' | 'compra_garantia' | 'general';

export interface ArchivoActivo {
  idArchivo: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
  categoria: CategoriaArchivoActivo;
  epigrafe: string | null;
  fechaCreacion: string;
}

export interface ActivoResumen {
  idActivo: string;
  codigo: string;
  nombre: string;
  estado: EstadoActivo;
  condicion: CondicionActivo;
  marca: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  idCategoria: string | null;
  categoriaNombre: string | null;
  categoriaColor: string | null;
  idUbicacion: string | null;
  ubicacionNombre: string | null;
  idPartner: string | null;
  partnerNombre: string | null;
  partnerCodigo: string | null;
  idResponsable: string | null;
  responsableNombre: string | null;
  responsableExterno: string | null;
  idCuenta: string | null;
  cuentaNombre: string | null;
  valorCompra: number | null;
  moneda: MonedaActivo;
  idArchivoFoto: string | null;
  qrModo: ModoQr | null;
  qrTextoSuperior: string | null;
  qrTextoInferior: string | null;
  activo: boolean;
  fechaActualizacion: string;
}

export interface ActivoDetalle extends ActivoResumen {
  descripcion: string | null;
  idProveedor: string | null;
  proveedorNombre: string | null;
  fechaCompra: string | null;
  garantiaHasta: string | null;
  notas: string | null;
  fechaCreacion: string;
  fotos: ArchivoActivo[];
  adjuntosCompra: ArchivoActivo[];
  qrEfectivo: ConfiguracionQrResuelta;
}

export interface MantenimientoActivo {
  idMantenimiento: string;
  idActivo: string;
  activoCodigo: string;
  activoNombre: string;
  tipo: TipoMantenimiento;
  estado: EstadoMantenimiento;
  prioridad: PrioridadMantenimiento;
  titulo: string;
  descripcion: string | null;
  fechaProgramada: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  proximoMantenimiento: string | null;
  idProveedor: string | null;
  proveedorNombre: string | null;
  tecnicoResponsable: string | null;
  costo: number | null;
  moneda: MonedaActivo;
  resolucion: string | null;
  creadoPorNombre: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
  adjuntos: ArchivoActivo[];
}

export interface ImputacionActivo {
  idImputacion: string;
  idActivo: string;
  activoCodigo: string;
  activoNombre: string;
  tipo: TipoImputacion;
  fecha: string;
  fechaDevolucionEstimada: string | null;
  idPartner: string | null;
  partnerNombre: string | null;
  idUsuarioResponsable: string | null;
  usuarioResponsableNombre: string | null;
  responsableExterno: string | null;
  idCuenta: string | null;
  cuentaNombre: string | null;
  idUbicacion: string | null;
  ubicacionNombre: string | null;
  condicionRegistrada: CondicionActivo | null;
  comentario: string;
  registradoPorNombre: string | null;
  fechaCreacion: string;
  fotos: ArchivoActivo[];
}

export interface ResumenDashboardActivos {
  totalActivos: number;
  porEstado: Record<EstadoActivo, number>;
  mantenimientosPendientes: number;
  mantenimientosEnCurso: number;
  mantenimientosVencidos: number;
  imputacionesUltimos30Dias: number;
  valorTotalArs: number;
  valorTotalUsd: number;
}

function isoDate(v: Date | string | null): string | null {
  if (v === null) return null;
  if (typeof v === 'string') return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}

function isoTimestamp(v: Date | string): string {
  if (typeof v === 'string') return v;
  return v.toISOString();
}

export const activosRepository = {
  // -------------------------------------------------------------------
  // Resumen / Dashboard
  // -------------------------------------------------------------------
  async resumen(partnersHabilitados: string[]): Promise<ResumenDashboardActivos> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;

    const { rows: estadosRows } = await query<{
      estado: EstadoActivo;
      cantidad: string;
      valor_ars: string;
      valor_usd: string;
    }>(
      `SELECT estado,
              count(*)::text AS cantidad,
              coalesce(sum(CASE WHEN moneda = 'ARS' THEN valor_compra ELSE 0 END), 0)::text AS valor_ars,
              coalesce(sum(CASE WHEN moneda = 'USD' THEN valor_compra ELSE 0 END), 0)::text AS valor_usd
         FROM activos
        WHERE activo = true
          AND ($1::uuid[] IS NULL OR id_partner = ANY($1::uuid[]))
        GROUP BY estado`,
      [alcance],
    );

    const porEstado: Record<EstadoActivo, number> = {
      disponible: 0,
      asignado: 0,
      en_mantenimiento: 0,
      en_reparacion: 0,
      dado_de_baja: 0,
      extraviado: 0,
    };

    let totalActivos = 0;
    let valorTotalArs = 0;
    let valorTotalUsd = 0;

    for (const r of estadosRows) {
      const n = Number(r.cantidad);
      porEstado[r.estado] = n;
      totalActivos += n;
      valorTotalArs += Number(r.valor_ars);
      valorTotalUsd += Number(r.valor_usd);
    }

    const { rows: mntRows } = await query<{
      pendientes: string;
      en_curso: string;
      vencidos: string;
    }>(
      `SELECT
          count(*) FILTER (WHERE m.estado = 'programado')::text AS pendientes,
          count(*) FILTER (WHERE m.estado = 'en_curso')::text AS en_curso,
          count(*) FILTER (
            WHERE m.estado IN ('programado', 'en_curso')
              AND m.fecha_programada IS NOT NULL
              AND m.fecha_programada < current_date
          )::text AS vencidos
         FROM activos_mantenimientos m
         JOIN activos a ON a.id_activo = m.id_activo
        WHERE a.activo = true
          AND ($1::uuid[] IS NULL OR a.id_partner = ANY($1::uuid[]))`,
      [alcance],
    );

    const { rows: impRows } = await query<{ cantidad: string }>(
      `SELECT count(*)::text AS cantidad
         FROM activos_imputaciones i
         JOIN activos a ON a.id_activo = i.id_activo
        WHERE i.fecha >= now() - interval '30 days'
          AND ($1::uuid[] IS NULL OR a.id_partner = ANY($1::uuid[]))`,
      [alcance],
    );

    return {
      totalActivos,
      porEstado,
      mantenimientosPendientes: Number(mntRows[0]?.pendientes ?? 0),
      mantenimientosEnCurso: Number(mntRows[0]?.en_curso ?? 0),
      mantenimientosVencidos: Number(mntRows[0]?.vencidos ?? 0),
      imputacionesUltimos30Dias: Number(impRows[0]?.cantidad ?? 0),
      valorTotalArs,
      valorTotalUsd,
    };
  },

  // -------------------------------------------------------------------
  // Categorias
  // -------------------------------------------------------------------
  async listarCategorias(soloActivas?: boolean): Promise<CategoriaActivo[]> {
    const { rows } = await query<{
      id_categoria: string;
      nombre: string;
      prefijo: string;
      descripcion: string | null;
      color: string;
      activa: boolean;
      orden: number;
    }>(
      `SELECT id_categoria, nombre, prefijo, descripcion, color, activa, orden
         FROM categorias_activos
        WHERE ($1::boolean IS NULL OR activa = $1)
        ORDER BY orden ASC, nombre ASC`,
      [soloActivas ?? null],
    );
    return rows.map((r) => ({
      idCategoria: r.id_categoria,
      nombre: r.nombre,
      prefijo: r.prefijo,
      descripcion: r.descripcion,
      color: r.color,
      activa: r.activa,
      orden: r.orden,
    }));
  },

  async crearCategoria(datos: {
    nombre: string;
    prefijo: string;
    descripcion?: string | null | undefined;
    color: string;
    orden: number;
  }): Promise<CategoriaActivo> {
    const { rows } = await query<{
      id_categoria: string;
      nombre: string;
      prefijo: string;
      descripcion: string | null;
      color: string;
      activa: boolean;
      orden: number;
    }>(
      `INSERT INTO categorias_activos (nombre, prefijo, descripcion, color, orden)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_categoria, nombre, prefijo, descripcion, color, activa, orden`,
      [datos.nombre, datos.prefijo, datos.descripcion ?? null, datos.color, datos.orden],
    );
    const r = rows[0]!;
    return {
      idCategoria: r.id_categoria,
      nombre: r.nombre,
      prefijo: r.prefijo,
      descripcion: r.descripcion,
      color: r.color,
      activa: r.activa,
      orden: r.orden,
    };
  },

  async actualizarCategoria(
    idCategoria: string,
    datos: {
      nombre?: string | undefined;
      prefijo?: string | undefined;
      descripcion?: string | null | undefined;
      color?: string | undefined;
      orden?: number | undefined;
      activa?: boolean | undefined;
    },
  ): Promise<CategoriaActivo | null> {
    const sets: string[] = [];
    const params: unknown[] = [idCategoria];
    const add = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (datos.nombre !== undefined) add('nombre', datos.nombre);
    if (datos.prefijo !== undefined) add('prefijo', datos.prefijo);
    if (datos.descripcion !== undefined) add('descripcion', datos.descripcion);
    if (datos.color !== undefined) add('color', datos.color);
    if (datos.orden !== undefined) add('orden', datos.orden);
    if (datos.activa !== undefined) add('activa', datos.activa);

    if (sets.length === 0) {
      const lista = await this.listarCategorias();
      return lista.find((c) => c.idCategoria === idCategoria) ?? null;
    }

    const { rows } = await query<{
      id_categoria: string;
      nombre: string;
      prefijo: string;
      descripcion: string | null;
      color: string;
      activa: boolean;
      orden: number;
    }>(
      `UPDATE categorias_activos
          SET ${sets.join(', ')}
        WHERE id_categoria = $1
       RETURNING id_categoria, nombre, prefijo, descripcion, color, activa, orden`,
      params,
    );
    const r = rows[0];
    if (!r) return null;
    return {
      idCategoria: r.id_categoria,
      nombre: r.nombre,
      prefijo: r.prefijo,
      descripcion: r.descripcion,
      color: r.color,
      activa: r.activa,
      orden: r.orden,
    };
  },

  // -------------------------------------------------------------------
  // Ubicaciones
  // -------------------------------------------------------------------
  async listarUbicaciones(soloActivas?: boolean): Promise<UbicacionActivo[]> {
    const { rows } = await query<{
      id_ubicacion: string;
      nombre: string;
      codigo: string | null;
      direccion: string | null;
      id_partner: string | null;
      partner_nombre: string | null;
      descripcion: string | null;
      activa: boolean;
    }>(
      `SELECT u.id_ubicacion, u.nombre, u.codigo, u.direccion, u.id_partner,
              p.razon_social AS partner_nombre, u.descripcion, u.activa
         FROM ubicaciones_activos u
         LEFT JOIN partners p ON p.id_partner = u.id_partner
        WHERE ($1::boolean IS NULL OR u.activa = $1)
        ORDER BY u.nombre ASC`,
      [soloActivas ?? null],
    );
    return rows.map((r) => ({
      idUbicacion: r.id_ubicacion,
      nombre: r.nombre,
      codigo: r.codigo,
      direccion: r.direccion,
      idPartner: r.id_partner,
      partnerNombre: r.partner_nombre,
      descripcion: r.descripcion,
      activa: r.activa,
    }));
  },

  async crearUbicacion(datos: {
    nombre: string;
    codigo?: string | null | undefined;
    direccion?: string | null | undefined;
    idPartner?: string | null | undefined;
    descripcion?: string | null | undefined;
  }): Promise<UbicacionActivo> {
    const { rows } = await query<{ id_ubicacion: string }>(
      `INSERT INTO ubicaciones_activos (nombre, codigo, direccion, id_partner, descripcion)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_ubicacion`,
      [
        datos.nombre,
        datos.codigo ?? null,
        datos.direccion ?? null,
        datos.idPartner ?? null,
        datos.descripcion ?? null,
      ],
    );
    const lista = await this.listarUbicaciones();
    return lista.find((u) => u.idUbicacion === rows[0]!.id_ubicacion)!;
  },

  async actualizarUbicacion(
    idUbicacion: string,
    datos: {
      nombre?: string | undefined;
      codigo?: string | null | undefined;
      direccion?: string | null | undefined;
      idPartner?: string | null | undefined;
      descripcion?: string | null | undefined;
      activa?: boolean | undefined;
    },
  ): Promise<UbicacionActivo | null> {
    const sets: string[] = [];
    const params: unknown[] = [idUbicacion];
    const add = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (datos.nombre !== undefined) add('nombre', datos.nombre);
    if (datos.codigo !== undefined) add('codigo', datos.codigo);
    if (datos.direccion !== undefined) add('direccion', datos.direccion);
    if (datos.idPartner !== undefined) add('id_partner', datos.idPartner);
    if (datos.descripcion !== undefined) add('descripcion', datos.descripcion);
    if (datos.activa !== undefined) add('activa', datos.activa);

    if (sets.length > 0) {
      const { rowCount } = await query(
        `UPDATE ubicaciones_activos SET ${sets.join(', ')} WHERE id_ubicacion = $1`,
        params,
      );
      if (rowCount === 0) return null;
    }

    const lista = await this.listarUbicaciones();
    return lista.find((u) => u.idUbicacion === idUbicacion) ?? null;
  },

  // -------------------------------------------------------------------
  // Configuracion QR por Partner (y default Basalto)
  // -------------------------------------------------------------------
  async listarConfiguracionesQr(partnersHabilitados: string[]): Promise<ConfiguracionQrPartner[]> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;
    const { rows } = await query<{
      id_configuracion: string;
      id_partner: string | null;
      partner_codigo: string | null;
      partner_nombre: string | null;
      modo_default: ModoQr;
      texto_superior: string | null;
      texto_inferior: string | null;
      mostrar_codigo: boolean;
      mostrar_nombre: boolean;
      id_archivo_logo: string | null;
      fecha_actualizacion: Date;
    }>(
      `SELECT c.id_configuracion, c.id_partner, p.codigo AS partner_codigo,
              p.razon_social AS partner_nombre, c.modo_default, c.texto_superior,
              c.texto_inferior, c.mostrar_codigo, c.mostrar_nombre,
              c.id_archivo_logo, c.fecha_actualizacion
         FROM configuracion_qr_partners c
         LEFT JOIN partners p ON p.id_partner = c.id_partner
        WHERE ($1::uuid[] IS NULL OR c.id_partner IS NULL OR c.id_partner = ANY($1::uuid[]))
        ORDER BY (c.id_partner IS NULL) DESC, p.razon_social ASC`,
      [alcance],
    );
    return rows.map((r) => ({
      idConfiguracion: r.id_configuracion,
      idPartner: r.id_partner,
      partnerCodigo: r.partner_codigo,
      partnerNombre: r.partner_nombre,
      esDefaultBasalto: r.id_partner === null,
      modoDefault: r.modo_default,
      textoSuperior: r.texto_superior,
      textoInferior: r.texto_inferior,
      mostrarCodigo: r.mostrar_codigo,
      mostrarNombre: r.mostrar_nombre,
      idArchivoLogo: r.id_archivo_logo,
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
    }));
  },

  async guardarConfigQr(
    cliente: PoolClient,
    idPartner: string | null,
    datos: {
      modoDefault: ModoQr;
      textoSuperior?: string | null | undefined;
      textoInferior?: string | null | undefined;
      mostrarCodigo: boolean;
      mostrarNombre: boolean;
      idArchivoLogo?: string | null | undefined;
    },
  ): Promise<ConfiguracionQrPartner> {
    if (idPartner === null) {
      const { rows: existentes } = await cliente.query<{ id_configuracion: string }>(
        `SELECT id_configuracion FROM configuracion_qr_partners WHERE id_partner IS NULL`,
      );
      if (existentes[0]) {
        await cliente.query(
          `UPDATE configuracion_qr_partners
              SET modo_default = $1,
                  texto_superior = $2,
                  texto_inferior = $3,
                  mostrar_codigo = $4,
                  mostrar_nombre = $5,
                  id_archivo_logo = CASE WHEN $6::boolean THEN $7::uuid ELSE id_archivo_logo END
            WHERE id_configuracion = $8`,
          [
            datos.modoDefault,
            datos.textoSuperior ?? null,
            datos.textoInferior ?? null,
            datos.mostrarCodigo,
            datos.mostrarNombre,
            datos.idArchivoLogo !== undefined,
            datos.idArchivoLogo ?? null,
            existentes[0].id_configuracion,
          ],
        );
      } else {
        await cliente.query(
          `INSERT INTO configuracion_qr_partners (
             id_partner, modo_default, texto_superior, texto_inferior,
             mostrar_codigo, mostrar_nombre, id_archivo_logo
           ) VALUES (NULL, $1, $2, $3, $4, $5, $6)`,
          [
            datos.modoDefault,
            datos.textoSuperior ?? null,
            datos.textoInferior ?? null,
            datos.mostrarCodigo,
            datos.mostrarNombre,
            datos.idArchivoLogo ?? null,
          ],
        );
      }
    } else {
      await cliente.query(
        `INSERT INTO configuracion_qr_partners (
           id_partner, modo_default, texto_superior, texto_inferior,
           mostrar_codigo, mostrar_nombre, id_archivo_logo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id_partner) DO UPDATE
           SET modo_default = EXCLUDED.modo_default,
               texto_superior = EXCLUDED.texto_superior,
               texto_inferior = EXCLUDED.texto_inferior,
               mostrar_codigo = EXCLUDED.mostrar_codigo,
               mostrar_nombre = EXCLUDED.mostrar_nombre,
               id_archivo_logo = CASE WHEN $8::boolean THEN EXCLUDED.id_archivo_logo ELSE configuracion_qr_partners.id_archivo_logo END`,
        [
          idPartner,
          datos.modoDefault,
          datos.textoSuperior ?? null,
          datos.textoInferior ?? null,
          datos.mostrarCodigo,
          datos.mostrarNombre,
          datos.idArchivoLogo ?? null,
          datos.idArchivoLogo !== undefined,
        ],
      );
    }

    const { rows } = await cliente.query<{
      id_configuracion: string;
      id_partner: string | null;
      partner_codigo: string | null;
      partner_nombre: string | null;
      modo_default: ModoQr;
      texto_superior: string | null;
      texto_inferior: string | null;
      mostrar_codigo: boolean;
      mostrar_nombre: boolean;
      id_archivo_logo: string | null;
      fecha_actualizacion: Date;
    }>(
      `SELECT c.id_configuracion, c.id_partner, p.codigo AS partner_codigo,
              p.razon_social AS partner_nombre, c.modo_default, c.texto_superior,
              c.texto_inferior, c.mostrar_codigo, c.mostrar_nombre,
              c.id_archivo_logo, c.fecha_actualizacion
         FROM configuracion_qr_partners c
         LEFT JOIN partners p ON p.id_partner = c.id_partner
        WHERE ($1::uuid IS NULL AND c.id_partner IS NULL)
           OR c.id_partner = $1`,
      [idPartner],
    );
    const r = rows[0]!;
    return {
      idConfiguracion: r.id_configuracion,
      idPartner: r.id_partner,
      partnerCodigo: r.partner_codigo,
      partnerNombre: r.partner_nombre,
      esDefaultBasalto: r.id_partner === null,
      modoDefault: r.modo_default,
      textoSuperior: r.texto_superior,
      textoInferior: r.texto_inferior,
      mostrarCodigo: r.mostrar_codigo,
      mostrarNombre: r.mostrar_nombre,
      idArchivoLogo: r.id_archivo_logo,
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
    };
  },

  async eliminarConfigQrPartner(idPartner: string): Promise<boolean> {
    const { rowCount } = await query(
      `DELETE FROM configuracion_qr_partners WHERE id_partner = $1`,
      [idPartner],
    );
    return (rowCount ?? 0) > 0;
  },

  async resolverConfigQrParaActivo(args: {
    idPartner: string | null;
    qrModo: ModoQr | null;
    qrTextoSuperior: string | null;
    qrTextoInferior: string | null;
  }): Promise<ConfiguracionQrResuelta> {
    const { rows } = await query<{
      id_partner: string | null;
      modo_default: ModoQr;
      texto_superior: string | null;
      texto_inferior: string | null;
      mostrar_codigo: boolean;
      mostrar_nombre: boolean;
      id_archivo_logo: string | null;
    }>(
      `SELECT id_partner, modo_default, texto_superior, texto_inferior,
              mostrar_codigo, mostrar_nombre, id_archivo_logo
         FROM configuracion_qr_partners
        WHERE id_partner IS NULL
           OR ($1::uuid IS NOT NULL AND id_partner = $1)`,
      [args.idPartner],
    );

    const cfgPartner = args.idPartner ? rows.find((r) => r.id_partner === args.idPartner) : undefined;
    const cfgBasalto = rows.find((r) => r.id_partner === null);
    const base = cfgPartner ?? cfgBasalto;

    const tieneOverrideActivo =
      args.qrModo !== null || args.qrTextoSuperior !== null || args.qrTextoInferior !== null;

    const modo: ModoQr = args.qrModo ?? base?.modo_default ?? 'con_texto_y_logo';
    const textoSuperior = args.qrTextoSuperior ?? base?.texto_superior ?? 'BASALTO';
    const textoInferior = args.qrTextoInferior ?? base?.texto_inferior ?? null;
    const idArchivoLogo = cfgPartner?.id_archivo_logo ?? cfgBasalto?.id_archivo_logo ?? null;

    return {
      modo,
      textoSuperior,
      textoInferior,
      mostrarCodigo: base?.mostrar_codigo ?? true,
      mostrarNombre: base?.mostrar_nombre ?? true,
      idArchivoLogo,
      usarLogoBasalto: idArchivoLogo === null,
      origen: tieneOverrideActivo ? 'activo' : cfgPartner ? 'partner' : 'basalto',
    };
  },

  // -------------------------------------------------------------------
  // Activos (ABM)
  // -------------------------------------------------------------------
  async siguienteCodigo(idCategoria?: string): Promise<string> {
    let prefijo = 'ACT';
    if (idCategoria) {
      const { rows } = await query<{ prefijo: string }>(
        `SELECT prefijo FROM categorias_activos WHERE id_categoria = $1`,
        [idCategoria],
      );
      if (rows[0]?.prefijo) prefijo = rows[0].prefijo.toUpperCase();
    }

    const { rows } = await query<{ max_num: string | null }>(
      `SELECT max((regexp_match(upper(codigo), '^' || $1 || '-([0-9]+)$'))[1]::integer)::text AS max_num
         FROM activos
        WHERE upper(codigo) LIKE $1 || '-%'`,
      [prefijo],
    );

    const siguiente = (rows[0]?.max_num ? Number(rows[0].max_num) : 0) + 1;
    return `${prefijo}-${String(siguiente).padStart(4, '0')}`;
  },

  async listarActivos(filtros: {
    partnersHabilitados: string[];
    busqueda?: string | undefined;
    estado?: EstadoActivo | undefined;
    idCategoria?: string | undefined;
    idUbicacion?: string | undefined;
    idPartner?: string | undefined;
    idResponsable?: string | undefined;
    idCuenta?: string | undefined;
    soloActivos?: boolean | undefined;
    limite: number;
    desplazamiento: number;
  }): Promise<{ items: ActivoResumen[]; total: number }> {
    const alcance = filtros.partnersHabilitados.length > 0 ? filtros.partnersHabilitados : null;
    const conds: string[] = ['($1::uuid[] IS NULL OR a.id_partner = ANY($1::uuid[]))'];
    const params: unknown[] = [alcance];

    const add = (sqlFrag: (idx: number) => string, val: unknown) => {
      params.push(val);
      conds.push(sqlFrag(params.length));
    };

    if (filtros.soloActivos !== undefined) {
      add((i) => `a.activo = $${i}`, filtros.soloActivos);
    } else {
      conds.push('a.activo = true');
    }
    if (filtros.estado) add((i) => `a.estado = $${i}`, filtros.estado);
    if (filtros.idCategoria) add((i) => `a.id_categoria = $${i}`, filtros.idCategoria);
    if (filtros.idUbicacion) add((i) => `a.id_ubicacion = $${i}`, filtros.idUbicacion);
    if (filtros.idPartner) add((i) => `a.id_partner = $${i}`, filtros.idPartner);
    if (filtros.idResponsable) add((i) => `a.id_responsable = $${i}`, filtros.idResponsable);
    if (filtros.idCuenta) add((i) => `a.id_cuenta = $${i}`, filtros.idCuenta);
    if (filtros.busqueda) {
      add(
        (i) =>
          `(a.codigo ILIKE $${i} OR a.nombre ILIKE $${i} OR coalesce(a.marca,'') ILIKE $${i} OR coalesce(a.modelo,'') ILIKE $${i} OR coalesce(a.numero_serie,'') ILIKE $${i} OR coalesce(a.responsable_externo,'') ILIKE $${i})`,
        `%${filtros.busqueda}%`,
      );
    }

    const where = conds.join(' AND ');

    const { rows: countRows } = await query<{ total: string }>(
      `SELECT count(*)::text AS total FROM activos a WHERE ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const { rows } = await query<{
      id_activo: string;
      codigo: string;
      nombre: string;
      estado: EstadoActivo;
      condicion: CondicionActivo;
      marca: string | null;
      modelo: string | null;
      numero_serie: string | null;
      id_categoria: string | null;
      categoria_nombre: string | null;
      categoria_color: string | null;
      id_ubicacion: string | null;
      ubicacion_nombre: string | null;
      id_partner: string | null;
      partner_nombre: string | null;
      partner_codigo: string | null;
      id_responsable: string | null;
      responsable_nombre: string | null;
      responsable_externo: string | null;
      id_cuenta: string | null;
      cuenta_nombre: string | null;
      valor_compra: string | null;
      moneda: MonedaActivo;
      id_archivo_foto: string | null;
      qr_modo: ModoQr | null;
      qr_texto_superior: string | null;
      qr_texto_inferior: string | null;
      activo: boolean;
      fecha_actualizacion: Date;
    }>(
      `SELECT a.id_activo, a.codigo, a.nombre, a.estado, a.condicion,
              a.marca, a.modelo, a.numero_serie,
              a.id_categoria, c.nombre AS categoria_nombre, c.color AS categoria_color,
              a.id_ubicacion, u.nombre AS ubicacion_nombre,
              a.id_partner, p.razon_social AS partner_nombre, p.codigo AS partner_codigo,
              a.id_responsable, usr.nombre AS responsable_nombre, a.responsable_externo,
              a.id_cuenta, cta.nombre AS cuenta_nombre,
              a.valor_compra::text, a.moneda, a.id_archivo_foto,
              a.qr_modo, a.qr_texto_superior, a.qr_texto_inferior,
              a.activo, a.fecha_actualizacion
         FROM activos a
         LEFT JOIN categorias_activos c ON c.id_categoria = a.id_categoria
         LEFT JOIN ubicaciones_activos u ON u.id_ubicacion = a.id_ubicacion
         LEFT JOIN partners p ON p.id_partner = a.id_partner
         LEFT JOIN usuarios usr ON usr.id_usuario = a.id_responsable
         LEFT JOIN cuentas cta ON cta.id_cuenta = a.id_cuenta
        WHERE ${where}
        ORDER BY a.fecha_actualizacion DESC, a.codigo ASC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, filtros.limite, filtros.desplazamiento],
    );

    return {
      total,
      items: rows.map((r) => ({
        idActivo: r.id_activo,
        codigo: r.codigo,
        nombre: r.nombre,
        estado: r.estado,
        condicion: r.condicion,
        marca: r.marca,
        modelo: r.modelo,
        numeroSerie: r.numero_serie,
        idCategoria: r.id_categoria,
        categoriaNombre: r.categoria_nombre,
        categoriaColor: r.categoria_color,
        idUbicacion: r.id_ubicacion,
        ubicacionNombre: r.ubicacion_nombre,
        idPartner: r.id_partner,
        partnerNombre: r.partner_nombre,
        partnerCodigo: r.partner_codigo,
        idResponsable: r.id_responsable,
        responsableNombre: r.responsable_nombre,
        responsableExterno: r.responsable_externo,
        idCuenta: r.id_cuenta,
        cuentaNombre: r.cuenta_nombre,
        valorCompra: r.valor_compra !== null ? Number(r.valor_compra) : null,
        moneda: r.moneda,
        idArchivoFoto: r.id_archivo_foto,
        qrModo: r.qr_modo,
        qrTextoSuperior: r.qr_texto_superior,
        qrTextoInferior: r.qr_texto_inferior,
        activo: r.activo,
        fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
      })),
    };
  },

  async obtenerActivo(
    idActivo: string,
    partnersHabilitados: string[],
  ): Promise<ActivoDetalle | null> {
    const alcance = partnersHabilitados.length > 0 ? partnersHabilitados : null;
    const { rows } = await query<{
      id_activo: string;
      codigo: string;
      nombre: string;
      descripcion: string | null;
      estado: EstadoActivo;
      condicion: CondicionActivo;
      marca: string | null;
      modelo: string | null;
      numero_serie: string | null;
      id_categoria: string | null;
      categoria_nombre: string | null;
      categoria_color: string | null;
      id_ubicacion: string | null;
      ubicacion_nombre: string | null;
      id_partner: string | null;
      partner_nombre: string | null;
      partner_codigo: string | null;
      id_responsable: string | null;
      responsable_nombre: string | null;
      responsable_externo: string | null;
      id_cuenta: string | null;
      cuenta_nombre: string | null;
      id_proveedor: string | null;
      proveedor_nombre: string | null;
      fecha_compra: Date | null;
      valor_compra: string | null;
      moneda: MonedaActivo;
      garantia_hasta: Date | null;
      notas: string | null;
      id_archivo_foto: string | null;
      qr_modo: ModoQr | null;
      qr_texto_superior: string | null;
      qr_texto_inferior: string | null;
      activo: boolean;
      fecha_creacion: Date;
      fecha_actualizacion: Date;
    }>(
      `SELECT a.id_activo, a.codigo, a.nombre, a.descripcion, a.estado, a.condicion,
              a.marca, a.modelo, a.numero_serie,
              a.id_categoria, c.nombre AS categoria_nombre, c.color AS categoria_color,
              a.id_ubicacion, u.nombre AS ubicacion_nombre,
              a.id_partner, p.razon_social AS partner_nombre, p.codigo AS partner_codigo,
              a.id_responsable, usr.nombre AS responsable_nombre, a.responsable_externo,
              a.id_cuenta, cta.nombre AS cuenta_nombre,
              a.id_proveedor, prov.razon_social AS proveedor_nombre,
              a.fecha_compra, a.valor_compra::text, a.moneda, a.garantia_hasta, a.notas,
              a.id_archivo_foto, a.qr_modo, a.qr_texto_superior, a.qr_texto_inferior,
              a.activo, a.fecha_creacion, a.fecha_actualizacion
         FROM activos a
         LEFT JOIN categorias_activos c ON c.id_categoria = a.id_categoria
         LEFT JOIN ubicaciones_activos u ON u.id_ubicacion = a.id_ubicacion
         LEFT JOIN partners p ON p.id_partner = a.id_partner
         LEFT JOIN partners prov ON prov.id_partner = a.id_proveedor
         LEFT JOIN usuarios usr ON usr.id_usuario = a.id_responsable
         LEFT JOIN cuentas cta ON cta.id_cuenta = a.id_cuenta
        WHERE a.id_activo = $1
          AND ($2::uuid[] IS NULL OR a.id_partner = ANY($2::uuid[]))`,
      [idActivo, alcance],
    );

    const r = rows[0];
    if (!r) return null;

    const [archivosActivo, qrEfectivo] = await Promise.all([
      this.listarArchivosDe('activo', idActivo),
      this.resolverConfigQrParaActivo({
        idPartner: r.id_partner,
        qrModo: r.qr_modo,
        qrTextoSuperior: r.qr_texto_superior,
        qrTextoInferior: r.qr_texto_inferior,
      }),
    ]);

    const fotos = archivosActivo.filter((f) => f.categoria !== 'compra_garantia');
    const adjuntosCompra = archivosActivo.filter((f) => f.categoria === 'compra_garantia');

    return {
      idActivo: r.id_activo,
      codigo: r.codigo,
      nombre: r.nombre,
      descripcion: r.descripcion,
      estado: r.estado,
      condicion: r.condicion,
      marca: r.marca,
      modelo: r.modelo,
      numeroSerie: r.numero_serie,
      idCategoria: r.id_categoria,
      categoriaNombre: r.categoria_nombre,
      categoriaColor: r.categoria_color,
      idUbicacion: r.id_ubicacion,
      ubicacionNombre: r.ubicacion_nombre,
      idPartner: r.id_partner,
      partnerNombre: r.partner_nombre,
      partnerCodigo: r.partner_codigo,
      idResponsable: r.id_responsable,
      responsableNombre: r.responsable_nombre,
      responsableExterno: r.responsable_externo,
      idCuenta: r.id_cuenta,
      cuentaNombre: r.cuenta_nombre,
      idProveedor: r.id_proveedor,
      proveedorNombre: r.proveedor_nombre,
      fechaCompra: isoDate(r.fecha_compra),
      valorCompra: r.valor_compra !== null ? Number(r.valor_compra) : null,
      moneda: r.moneda,
      garantiaHasta: isoDate(r.garantia_hasta),
      notas: r.notas,
      idArchivoFoto: r.id_archivo_foto,
      qrModo: r.qr_modo,
      qrTextoSuperior: r.qr_texto_superior,
      qrTextoInferior: r.qr_texto_inferior,
      activo: r.activo,
      fechaCreacion: isoTimestamp(r.fecha_creacion),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
      fotos,
      adjuntosCompra,
      qrEfectivo,
    };
  },

  async crearActivo(
    cliente: PoolClient,
    datos: {
      codigo: string;
      nombre: string;
      descripcion?: string | null | undefined;
      idCategoria?: string | null | undefined;
      estado: EstadoActivo;
      condicion: CondicionActivo;
      marca?: string | null | undefined;
      modelo?: string | null | undefined;
      numeroSerie?: string | null | undefined;
      idUbicacion?: string | null | undefined;
      idPartner?: string | null | undefined;
      idResponsable?: string | null | undefined;
      responsableExterno?: string | null | undefined;
      idCuenta?: string | null | undefined;
      idProveedor?: string | null | undefined;
      fechaCompra?: string | null | undefined;
      valorCompra?: number | null | undefined;
      moneda: MonedaActivo;
      garantiaHasta?: string | null | undefined;
      notas?: string | null | undefined;
      idArchivoFoto?: string | null | undefined;
      qrModo?: ModoQr | null | undefined;
      qrTextoSuperior?: string | null | undefined;
      qrTextoInferior?: string | null | undefined;
      creadoPor: string;
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_activo: string }>(
      `INSERT INTO activos (
         codigo, nombre, descripcion, id_categoria, estado, condicion,
         marca, modelo, numero_serie, id_ubicacion, id_partner,
         id_responsable, responsable_externo, id_cuenta, id_proveedor,
         fecha_compra, valor_compra, moneda, garantia_hasta, notas,
         id_archivo_foto, qr_modo, qr_texto_superior, qr_texto_inferior, creado_por
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15,
         $16, $17, $18, $19, $20,
         $21, $22, $23, $24, $25
       ) RETURNING id_activo`,
      [
        datos.codigo,
        datos.nombre,
        datos.descripcion ?? null,
        datos.idCategoria ?? null,
        datos.estado,
        datos.condicion,
        datos.marca ?? null,
        datos.modelo ?? null,
        datos.numeroSerie ?? null,
        datos.idUbicacion ?? null,
        datos.idPartner ?? null,
        datos.idResponsable ?? null,
        datos.responsableExterno ?? null,
        datos.idCuenta ?? null,
        datos.idProveedor ?? null,
        datos.fechaCompra ?? null,
        datos.valorCompra ?? null,
        datos.moneda,
        datos.garantiaHasta ?? null,
        datos.notas ?? null,
        datos.idArchivoFoto ?? null,
        datos.qrModo ?? null,
        datos.qrTextoSuperior ?? null,
        datos.qrTextoInferior ?? null,
        datos.creadoPor,
      ],
    );
    return rows[0]!.id_activo;
  },

  async actualizarActivo(
    cliente: PoolClient,
    idActivo: string,
    campos: Record<string, unknown>,
  ): Promise<boolean> {
    const mapaColumna: Record<string, string> = {
      codigo: 'codigo',
      nombre: 'nombre',
      descripcion: 'descripcion',
      idCategoria: 'id_categoria',
      estado: 'estado',
      condicion: 'condicion',
      marca: 'marca',
      modelo: 'modelo',
      numeroSerie: 'numero_serie',
      idUbicacion: 'id_ubicacion',
      idPartner: 'id_partner',
      idResponsable: 'id_responsable',
      responsableExterno: 'responsable_externo',
      idCuenta: 'id_cuenta',
      idProveedor: 'id_proveedor',
      fechaCompra: 'fecha_compra',
      valorCompra: 'valor_compra',
      moneda: 'moneda',
      garantiaHasta: 'garantia_hasta',
      notas: 'notas',
      idArchivoFoto: 'id_archivo_foto',
      qrModo: 'qr_modo',
      qrTextoSuperior: 'qr_texto_superior',
      qrTextoInferior: 'qr_texto_inferior',
      activo: 'activo',
    };

    const sets: string[] = [];
    const params: unknown[] = [idActivo];

    for (const [clave, valor] of Object.entries(campos)) {
      const col = mapaColumna[clave];
      if (!col || valor === undefined) continue;
      params.push(valor);
      sets.push(`${col} = $${params.length}`);
    }

    if (sets.length === 0) return true;

    const { rowCount } = await cliente.query(
      `UPDATE activos SET ${sets.join(', ')} WHERE id_activo = $1`,
      params,
    );
    return (rowCount ?? 0) > 0;
  },

  async darDeBajaActivo(idActivo: string): Promise<boolean> {
    const { rowCount } = await query(
      `UPDATE activos SET activo = false, estado = 'dado_de_baja' WHERE id_activo = $1`,
      [idActivo],
    );
    return (rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Archivos de activos / imputaciones / mantenimientos
  // -------------------------------------------------------------------
  async vincularArchivos(
    cliente: PoolClient,
    origen: {
      tipo: 'activo' | 'imputacion' | 'mantenimiento';
      idEntidad: string;
      categoria?: CategoriaArchivoActivo | undefined;
    },
    idArchivos: string[],
  ): Promise<void> {
    const categoria = origen.categoria ?? 'foto';
    for (const idArchivo of idArchivos) {
      await cliente.query(
        `INSERT INTO activos_archivos (id_archivo, id_activo, id_imputacion, id_mantenimiento, categoria)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          idArchivo,
          origen.tipo === 'activo' ? origen.idEntidad : null,
          origen.tipo === 'imputacion' ? origen.idEntidad : null,
          origen.tipo === 'mantenimiento' ? origen.idEntidad : null,
          categoria,
        ],
      );
    }
  },

  async desvincularArchivosDeActivo(
    cliente: PoolClient,
    idActivo: string,
    idArchivos: string[],
  ): Promise<void> {
    if (idArchivos.length === 0) return;
    await cliente.query(
      `DELETE FROM activos_archivos
        WHERE id_activo = $1
          AND id_archivo = ANY($2::uuid[])`,
      [idActivo, idArchivos],
    );
  },

  async listarArchivosDe(
    tipo: 'activo' | 'imputacion' | 'mantenimiento',
    idEntidad: string,
  ): Promise<ArchivoActivo[]> {
    const col =
      tipo === 'activo'
        ? 'aa.id_activo'
        : tipo === 'imputacion'
          ? 'aa.id_imputacion'
          : 'aa.id_mantenimiento';
    const { rows } = await query<{
      id_archivo: string;
      nombre: string;
      mime_type: string | null;
      tamano_bytes: string | null;
      categoria: CategoriaArchivoActivo;
      epigrafe: string | null;
      fecha_creacion: Date;
    }>(
      `SELECT a.id_archivo, a.nombre, a.mime_type, a.tamano_bytes, aa.categoria, aa.epigrafe, aa.fecha_creacion
         FROM activos_archivos aa
         JOIN archivos a ON a.id_archivo = aa.id_archivo
        WHERE ${col} = $1
        ORDER BY aa.fecha_creacion ASC`,
      [idEntidad],
    );
    return rows.map((r) => ({
      idArchivo: r.id_archivo,
      nombre: r.nombre,
      mimeType: r.mime_type ?? 'application/octet-stream',
      tamanoBytes: r.tamano_bytes !== null ? Number(r.tamano_bytes) : 0,
      categoria: r.categoria,
      epigrafe: r.epigrafe,
      fechaCreacion: isoTimestamp(r.fecha_creacion),
    }));
  },

  async listarArchivosPorLote(
    tipo: 'imputacion' | 'mantenimiento',
    ids: string[],
  ): Promise<Map<string, ArchivoActivo[]>> {
    const mapa = new Map<string, ArchivoActivo[]>();
    if (ids.length === 0) return mapa;
    const col = tipo === 'imputacion' ? 'aa.id_imputacion' : 'aa.id_mantenimiento';
    const { rows } = await query<{
      id_entidad: string;
      id_archivo: string;
      nombre: string;
      mime_type: string | null;
      tamano_bytes: string | null;
      categoria: CategoriaArchivoActivo;
      epigrafe: string | null;
      fecha_creacion: Date;
    }>(
      `SELECT ${col} AS id_entidad, a.id_archivo, a.nombre, a.mime_type,
              a.tamano_bytes, aa.categoria, aa.epigrafe, aa.fecha_creacion
         FROM activos_archivos aa
         JOIN archivos a ON a.id_archivo = aa.id_archivo
        WHERE ${col} = ANY($1::uuid[])
        ORDER BY aa.fecha_creacion ASC`,
      [ids],
    );
    for (const r of rows) {
      const lista = mapa.get(r.id_entidad) ?? [];
      lista.push({
        idArchivo: r.id_archivo,
        nombre: r.nombre,
        mimeType: r.mime_type ?? 'application/octet-stream',
        tamanoBytes: r.tamano_bytes !== null ? Number(r.tamano_bytes) : 0,
        categoria: r.categoria,
        epigrafe: r.epigrafe,
        fechaCreacion: isoTimestamp(r.fecha_creacion),
      });
      mapa.set(r.id_entidad, lista);
    }
    return mapa;
  },

  // -------------------------------------------------------------------
  // Mantenimientos y reparaciones
  // -------------------------------------------------------------------
  async listarMantenimientos(filtros: {
    partnersHabilitados: string[];
    idActivo?: string | undefined;
    estado?: EstadoMantenimiento | undefined;
    tipo?: TipoMantenimiento | undefined;
    prioridad?: PrioridadMantenimiento | undefined;
    busqueda?: string | undefined;
    soloVencidos?: boolean | undefined;
    limite: number;
    desplazamiento: number;
  }): Promise<{ items: MantenimientoActivo[]; total: number }> {
    const alcance = filtros.partnersHabilitados.length > 0 ? filtros.partnersHabilitados : null;
    const conds: string[] = ['($1::uuid[] IS NULL OR a.id_partner = ANY($1::uuid[]))'];
    const params: unknown[] = [alcance];

    const add = (sqlFrag: (idx: number) => string, val: unknown) => {
      params.push(val);
      conds.push(sqlFrag(params.length));
    };

    if (filtros.idActivo) add((i) => `m.id_activo = $${i}`, filtros.idActivo);
    if (filtros.estado) add((i) => `m.estado = $${i}`, filtros.estado);
    if (filtros.tipo) add((i) => `m.tipo = $${i}`, filtros.tipo);
    if (filtros.prioridad) add((i) => `m.prioridad = $${i}`, filtros.prioridad);
    if (filtros.soloVencidos) {
      conds.push(
        `m.estado IN ('programado', 'en_curso') AND m.fecha_programada IS NOT NULL AND m.fecha_programada < current_date`,
      );
    }
    if (filtros.busqueda) {
      add(
        (i) =>
          `(m.titulo ILIKE $${i} OR coalesce(m.descripcion,'') ILIKE $${i} OR a.codigo ILIKE $${i} OR a.nombre ILIKE $${i} OR coalesce(m.tecnico_responsable,'') ILIKE $${i})`,
        `%${filtros.busqueda}%`,
      );
    }

    const where = conds.join(' AND ');

    const { rows: countRows } = await query<{ total: string }>(
      `SELECT count(*)::text AS total
         FROM activos_mantenimientos m
         JOIN activos a ON a.id_activo = m.id_activo
        WHERE ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const { rows } = await query<{
      id_mantenimiento: string;
      id_activo: string;
      activo_codigo: string;
      activo_nombre: string;
      tipo: TipoMantenimiento;
      estado: EstadoMantenimiento;
      prioridad: PrioridadMantenimiento;
      titulo: string;
      descripcion: string | null;
      fecha_programada: Date | null;
      fecha_inicio: Date | null;
      fecha_fin: Date | null;
      proximo_mantenimiento: Date | null;
      id_proveedor: string | null;
      proveedor_nombre: string | null;
      tecnico_responsable: string | null;
      costo: string | null;
      moneda: MonedaActivo;
      resolucion: string | null;
      creado_por_nombre: string | null;
      fecha_creacion: Date;
      fecha_actualizacion: Date;
    }>(
      `SELECT m.id_mantenimiento, m.id_activo, a.codigo AS activo_codigo, a.nombre AS activo_nombre,
              m.tipo, m.estado, m.prioridad, m.titulo, m.descripcion,
              m.fecha_programada, m.fecha_inicio, m.fecha_fin, m.proximo_mantenimiento,
              m.id_proveedor, prov.razon_social AS proveedor_nombre,
              m.tecnico_responsable, m.costo::text, m.moneda, m.resolucion,
              u.nombre AS creado_por_nombre, m.fecha_creacion, m.fecha_actualizacion
         FROM activos_mantenimientos m
         JOIN activos a ON a.id_activo = m.id_activo
         LEFT JOIN partners prov ON prov.id_partner = m.id_proveedor
         LEFT JOIN usuarios u ON u.id_usuario = m.creado_por
        WHERE ${where}
        ORDER BY
          CASE m.estado WHEN 'en_curso' THEN 0 WHEN 'programado' THEN 1 WHEN 'completado' THEN 2 ELSE 3 END,
          coalesce(m.fecha_programada, m.fecha_creacion::date) DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, filtros.limite, filtros.desplazamiento],
    );

    const adjuntosMapa = await this.listarArchivosPorLote(
      'mantenimiento',
      rows.map((r) => r.id_mantenimiento),
    );

    return {
      total,
      items: rows.map((r) => ({
        idMantenimiento: r.id_mantenimiento,
        idActivo: r.id_activo,
        activoCodigo: r.activo_codigo,
        activoNombre: r.activo_nombre,
        tipo: r.tipo,
        estado: r.estado,
        prioridad: r.prioridad,
        titulo: r.titulo,
        descripcion: r.descripcion,
        fechaProgramada: isoDate(r.fecha_programada),
        fechaInicio: isoDate(r.fecha_inicio),
        fechaFin: isoDate(r.fecha_fin),
        proximoMantenimiento: isoDate(r.proximo_mantenimiento),
        idProveedor: r.id_proveedor,
        proveedorNombre: r.proveedor_nombre,
        tecnicoResponsable: r.tecnico_responsable,
        costo: r.costo !== null ? Number(r.costo) : null,
        moneda: r.moneda,
        resolucion: r.resolucion,
        creadoPorNombre: r.creado_por_nombre,
        fechaCreacion: isoTimestamp(r.fecha_creacion),
        fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
        adjuntos: adjuntosMapa.get(r.id_mantenimiento) ?? [],
      })),
    };
  },

  async obtenerMantenimiento(idMantenimiento: string): Promise<MantenimientoActivo | null> {
    const res = await this.listarMantenimientos({
      partnersHabilitados: [],
      limite: 1,
      desplazamiento: 0,
    });
    void res;
    const { rows } = await query<{
      id_mantenimiento: string;
      id_activo: string;
      activo_codigo: string;
      activo_nombre: string;
      tipo: TipoMantenimiento;
      estado: EstadoMantenimiento;
      prioridad: PrioridadMantenimiento;
      titulo: string;
      descripcion: string | null;
      fecha_programada: Date | null;
      fecha_inicio: Date | null;
      fecha_fin: Date | null;
      proximo_mantenimiento: Date | null;
      id_proveedor: string | null;
      proveedor_nombre: string | null;
      tecnico_responsable: string | null;
      costo: string | null;
      moneda: MonedaActivo;
      resolucion: string | null;
      creado_por_nombre: string | null;
      fecha_creacion: Date;
      fecha_actualizacion: Date;
    }>(
      `SELECT m.id_mantenimiento, m.id_activo, a.codigo AS activo_codigo, a.nombre AS activo_nombre,
              m.tipo, m.estado, m.prioridad, m.titulo, m.descripcion,
              m.fecha_programada, m.fecha_inicio, m.fecha_fin, m.proximo_mantenimiento,
              m.id_proveedor, prov.razon_social AS proveedor_nombre,
              m.tecnico_responsable, m.costo::text, m.moneda, m.resolucion,
              u.nombre AS creado_por_nombre, m.fecha_creacion, m.fecha_actualizacion
         FROM activos_mantenimientos m
         JOIN activos a ON a.id_activo = m.id_activo
         LEFT JOIN partners prov ON prov.id_partner = m.id_proveedor
         LEFT JOIN usuarios u ON u.id_usuario = m.creado_por
        WHERE m.id_mantenimiento = $1`,
      [idMantenimiento],
    );
    const r = rows[0];
    if (!r) return null;
    const adjuntos = await this.listarArchivosDe('mantenimiento', idMantenimiento);
    return {
      idMantenimiento: r.id_mantenimiento,
      idActivo: r.id_activo,
      activoCodigo: r.activo_codigo,
      activoNombre: r.activo_nombre,
      tipo: r.tipo,
      estado: r.estado,
      prioridad: r.prioridad,
      titulo: r.titulo,
      descripcion: r.descripcion,
      fechaProgramada: isoDate(r.fecha_programada),
      fechaInicio: isoDate(r.fecha_inicio),
      fechaFin: isoDate(r.fecha_fin),
      proximoMantenimiento: isoDate(r.proximo_mantenimiento),
      idProveedor: r.id_proveedor,
      proveedorNombre: r.proveedor_nombre,
      tecnicoResponsable: r.tecnico_responsable,
      costo: r.costo !== null ? Number(r.costo) : null,
      moneda: r.moneda,
      resolucion: r.resolucion,
      creadoPorNombre: r.creado_por_nombre,
      fechaCreacion: isoTimestamp(r.fecha_creacion),
      fechaActualizacion: isoTimestamp(r.fecha_actualizacion),
      adjuntos,
    };
  },

  async crearMantenimiento(
    cliente: PoolClient,
    datos: {
      idActivo: string;
      tipo: TipoMantenimiento;
      estado: EstadoMantenimiento;
      prioridad: PrioridadMantenimiento;
      titulo: string;
      descripcion?: string | null | undefined;
      fechaProgramada?: string | null | undefined;
      fechaInicio?: string | null | undefined;
      fechaFin?: string | null | undefined;
      proximoMantenimiento?: string | null | undefined;
      idProveedor?: string | null | undefined;
      tecnicoResponsable?: string | null | undefined;
      costo?: number | null | undefined;
      moneda: MonedaActivo;
      resolucion?: string | null | undefined;
      creadoPor: string;
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_mantenimiento: string }>(
      `INSERT INTO activos_mantenimientos (
         id_activo, tipo, estado, prioridad, titulo, descripcion,
         fecha_programada, fecha_inicio, fecha_fin, proximo_mantenimiento,
         id_proveedor, tecnico_responsable, costo, moneda, resolucion, creado_por
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id_mantenimiento`,
      [
        datos.idActivo,
        datos.tipo,
        datos.estado,
        datos.prioridad,
        datos.titulo,
        datos.descripcion ?? null,
        datos.fechaProgramada ?? null,
        datos.fechaInicio ?? null,
        datos.fechaFin ?? null,
        datos.proximoMantenimiento ?? null,
        datos.idProveedor ?? null,
        datos.tecnicoResponsable ?? null,
        datos.costo ?? null,
        datos.moneda,
        datos.resolucion ?? null,
        datos.creadoPor,
      ],
    );
    return rows[0]!.id_mantenimiento;
  },

  async actualizarMantenimiento(
    cliente: PoolClient,
    idMantenimiento: string,
    campos: Record<string, unknown>,
  ): Promise<{ idActivo: string; tipo: TipoMantenimiento; estado: EstadoMantenimiento } | null> {
    const mapaColumna: Record<string, string> = {
      tipo: 'tipo',
      estado: 'estado',
      prioridad: 'prioridad',
      titulo: 'titulo',
      descripcion: 'descripcion',
      fechaProgramada: 'fecha_programada',
      fechaInicio: 'fecha_inicio',
      fechaFin: 'fecha_fin',
      proximoMantenimiento: 'proximo_mantenimiento',
      idProveedor: 'id_proveedor',
      tecnicoResponsable: 'tecnico_responsable',
      costo: 'costo',
      moneda: 'moneda',
      resolucion: 'resolucion',
    };

    const sets: string[] = [];
    const params: unknown[] = [idMantenimiento];
    for (const [clave, valor] of Object.entries(campos)) {
      const col = mapaColumna[clave];
      if (!col || valor === undefined) continue;
      params.push(valor);
      sets.push(`${col} = $${params.length}`);
    }

    if (sets.length === 0) {
      const { rows } = await cliente.query<{
        id_activo: string;
        tipo: TipoMantenimiento;
        estado: EstadoMantenimiento;
      }>(
        `SELECT id_activo, tipo, estado FROM activos_mantenimientos WHERE id_mantenimiento = $1`,
        [idMantenimiento],
      );
      const r = rows[0];
      return r ? { idActivo: r.id_activo, tipo: r.tipo, estado: r.estado } : null;
    }

    const { rows } = await cliente.query<{
      id_activo: string;
      tipo: TipoMantenimiento;
      estado: EstadoMantenimiento;
    }>(
      `UPDATE activos_mantenimientos
          SET ${sets.join(', ')}
        WHERE id_mantenimiento = $1
       RETURNING id_activo, tipo, estado`,
      params,
    );
    const r = rows[0];
    return r ? { idActivo: r.id_activo, tipo: r.tipo, estado: r.estado } : null;
  },

  async eliminarMantenimiento(idMantenimiento: string): Promise<boolean> {
    const { rowCount } = await query(
      `DELETE FROM activos_mantenimientos WHERE id_mantenimiento = $1`,
      [idMantenimiento],
    );
    return (rowCount ?? 0) > 0;
  },

  // -------------------------------------------------------------------
  // Imputaciones (historico con comentarios y fotos)
  // -------------------------------------------------------------------
  async listarImputaciones(filtros: {
    partnersHabilitados: string[];
    idActivo?: string | undefined;
    tipo?: TipoImputacion | undefined;
    idPartner?: string | undefined;
    idUsuarioResponsable?: string | undefined;
    idCuenta?: string | undefined;
    busqueda?: string | undefined;
    limite: number;
    desplazamiento: number;
  }): Promise<{ items: ImputacionActivo[]; total: number }> {
    const alcance = filtros.partnersHabilitados.length > 0 ? filtros.partnersHabilitados : null;
    const conds: string[] = ['($1::uuid[] IS NULL OR a.id_partner = ANY($1::uuid[]))'];
    const params: unknown[] = [alcance];

    const add = (sqlFrag: (idx: number) => string, val: unknown) => {
      params.push(val);
      conds.push(sqlFrag(params.length));
    };

    if (filtros.idActivo) add((i) => `i.id_activo = $${i}`, filtros.idActivo);
    if (filtros.tipo) add((i) => `i.tipo = $${i}`, filtros.tipo);
    if (filtros.idPartner) add((i) => `i.id_partner = $${i}`, filtros.idPartner);
    if (filtros.idUsuarioResponsable) {
      add((i) => `i.id_usuario_responsable = $${i}`, filtros.idUsuarioResponsable);
    }
    if (filtros.idCuenta) add((i) => `i.id_cuenta = $${i}`, filtros.idCuenta);
    if (filtros.busqueda) {
      add(
        (i) =>
          `(i.comentario ILIKE $${i} OR a.codigo ILIKE $${i} OR a.nombre ILIKE $${i} OR coalesce(i.responsable_externo,'') ILIKE $${i} OR coalesce(p.razon_social,'') ILIKE $${i})`,
        `%${filtros.busqueda}%`,
      );
    }

    const where = conds.join(' AND ');

    const { rows: countRows } = await query<{ total: string }>(
      `SELECT count(*)::text AS total
         FROM activos_imputaciones i
         JOIN activos a ON a.id_activo = i.id_activo
         LEFT JOIN partners p ON p.id_partner = i.id_partner
        WHERE ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const { rows } = await query<{
      id_imputacion: string;
      id_activo: string;
      activo_codigo: string;
      activo_nombre: string;
      tipo: TipoImputacion;
      fecha: Date;
      fecha_devolucion_estimada: Date | null;
      id_partner: string | null;
      partner_nombre: string | null;
      id_usuario_responsable: string | null;
      usuario_responsable_nombre: string | null;
      responsable_externo: string | null;
      id_cuenta: string | null;
      cuenta_nombre: string | null;
      id_ubicacion: string | null;
      ubicacion_nombre: string | null;
      condicion_registrada: CondicionActivo | null;
      comentario: string;
      registrado_por_nombre: string | null;
      fecha_creacion: Date;
    }>(
      `SELECT i.id_imputacion, i.id_activo, a.codigo AS activo_codigo, a.nombre AS activo_nombre,
              i.tipo, i.fecha, i.fecha_devolucion_estimada,
              i.id_partner, p.razon_social AS partner_nombre,
              i.id_usuario_responsable, ur.nombre AS usuario_responsable_nombre,
              i.responsable_externo,
              i.id_cuenta, cta.nombre AS cuenta_nombre,
              i.id_ubicacion, ub.nombre AS ubicacion_nombre,
              i.condicion_registrada, i.comentario,
              reg.nombre AS registrado_por_nombre, i.fecha_creacion
         FROM activos_imputaciones i
         JOIN activos a ON a.id_activo = i.id_activo
         LEFT JOIN partners p ON p.id_partner = i.id_partner
         LEFT JOIN usuarios ur ON ur.id_usuario = i.id_usuario_responsable
         LEFT JOIN cuentas cta ON cta.id_cuenta = i.id_cuenta
         LEFT JOIN ubicaciones_activos ub ON ub.id_ubicacion = i.id_ubicacion
         LEFT JOIN usuarios reg ON reg.id_usuario = i.registrado_por
        WHERE ${where}
        ORDER BY i.fecha DESC, i.fecha_creacion DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...params, filtros.limite, filtros.desplazamiento],
    );

    const fotosMapa = await this.listarArchivosPorLote(
      'imputacion',
      rows.map((r) => r.id_imputacion),
    );

    return {
      total,
      items: rows.map((r) => ({
        idImputacion: r.id_imputacion,
        idActivo: r.id_activo,
        activoCodigo: r.activo_codigo,
        activoNombre: r.activo_nombre,
        tipo: r.tipo,
        fecha: isoTimestamp(r.fecha),
        fechaDevolucionEstimada: isoDate(r.fecha_devolucion_estimada),
        idPartner: r.id_partner,
        partnerNombre: r.partner_nombre,
        idUsuarioResponsable: r.id_usuario_responsable,
        usuarioResponsableNombre: r.usuario_responsable_nombre,
        responsableExterno: r.responsable_externo,
        idCuenta: r.id_cuenta,
        cuentaNombre: r.cuenta_nombre,
        idUbicacion: r.id_ubicacion,
        ubicacionNombre: r.ubicacion_nombre,
        condicionRegistrada: r.condicion_registrada,
        comentario: r.comentario,
        registradoPorNombre: r.registrado_por_nombre,
        fechaCreacion: isoTimestamp(r.fecha_creacion),
        fotos: fotosMapa.get(r.id_imputacion) ?? [],
      })),
    };
  },

  async crearImputacion(
    cliente: PoolClient,
    datos: {
      idActivo: string;
      tipo: TipoImputacion;
      fecha?: string | undefined;
      fechaDevolucionEstimada?: string | null | undefined;
      idPartner?: string | null | undefined;
      idUsuarioResponsable?: string | null | undefined;
      responsableExterno?: string | null | undefined;
      idCuenta?: string | null | undefined;
      idUbicacion?: string | null | undefined;
      condicionRegistrada?: CondicionActivo | null | undefined;
      comentario: string;
      registradoPor: string;
    },
  ): Promise<string> {
    const { rows } = await cliente.query<{ id_imputacion: string }>(
      `INSERT INTO activos_imputaciones (
         id_activo, tipo, fecha, fecha_devolucion_estimada,
         id_partner, id_usuario_responsable, responsable_externo,
         id_cuenta, id_ubicacion, condicion_registrada, comentario, registrado_por
       ) VALUES ($1, $2, coalesce($3::timestamptz, now()), $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id_imputacion`,
      [
        datos.idActivo,
        datos.tipo,
        datos.fecha ?? null,
        datos.fechaDevolucionEstimada ?? null,
        datos.idPartner ?? null,
        datos.idUsuarioResponsable ?? null,
        datos.responsableExterno ?? null,
        datos.idCuenta ?? null,
        datos.idUbicacion ?? null,
        datos.condicionRegistrada ?? null,
        datos.comentario,
        datos.registradoPor,
      ],
    );
    return rows[0]!.id_imputacion;
  },
};
