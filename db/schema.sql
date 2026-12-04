-- --------------------------------------------------------
-- Host:                         127.0.0.1
-- Versión del servidor:         PostgreSQL 18.7 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit
-- SO del servidor:              
-- HeidiSQL Versión:             12.15.0.7171
-- --------------------------------------------------------

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET NAMES  */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

-- Volcando estructura para función basalto.set_fecha_actualizacion
DELIMITER //
CREATE FUNCTION "set_fecha_actualizacion"() RETURNS UNKNOWN AS $$ 
BEGIN
  NEW.fecha_actualizacion := now();
  RETURN NEW;
END;
 $$//
DELIMITER ;

-- Volcando estructura para tabla basalto.agentes
CREATE TABLE IF NOT EXISTS "agentes" (
	"id_agente" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_usuario" UUID NOT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_agente"),
	UNIQUE ("id_usuario"),
	CONSTRAINT "agentes_usuario_fk" FOREIGN KEY ("id_usuario") REFERENCES "usuarios" ("id_usuario") ON UPDATE NO ACTION ON DELETE RESTRICT
);

-- Volcando datos para la tabla basalto.agentes: -1 rows
/*!40000 ALTER TABLE "agentes" DISABLE KEYS */;
/*!40000 ALTER TABLE "agentes" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.agentes_clientes
CREATE TABLE IF NOT EXISTS "agentes_clientes" (
	"id_agente_cliente" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_agente" UUID NOT NULL,
	"id_cliente" UUID NOT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_agente_cliente"),
	UNIQUE ("id_agente", "id_cliente"),
	CONSTRAINT "agentes_clientes_agente_fk" FOREIGN KEY ("id_agente") REFERENCES "agentes" ("id_agente") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "agentes_clientes_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "partners" ("id_partner") ON UPDATE NO ACTION ON DELETE CASCADE
)
CREATE INDEX "agentes_clientes_agente_idx" ON "" ("id_agente");
CREATE INDEX "agentes_clientes_cliente_idx" ON "" ("id_cliente");;

-- Volcando datos para la tabla basalto.agentes_clientes: -1 rows
/*!40000 ALTER TABLE "agentes_clientes" DISABLE KEYS */;
/*!40000 ALTER TABLE "agentes_clientes" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.archivos
CREATE TABLE IF NOT EXISTS "archivos" (
	"id_archivo" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_propietario" UUID NULL DEFAULT NULL,
	"nombre" VARCHAR(255) NOT NULL,
	"ruta" TEXT NOT NULL,
	"mime_type" VARCHAR(120) NULL DEFAULT NULL,
	"tamano_bytes" BIGINT NULL DEFAULT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_archivo"),
	UNIQUE ("ruta"),
	CONSTRAINT "archivos_propietario_fk" FOREIGN KEY ("id_propietario") REFERENCES "usuarios" ("id_usuario") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "archivos_tamano_chk" CHECK (((tamano_bytes IS NULL) OR (tamano_bytes >= 0)))
)
CREATE INDEX "archivos_propietario_idx" ON "" ("id_propietario");;

-- Volcando datos para la tabla basalto.archivos: -1 rows
/*!40000 ALTER TABLE "archivos" DISABLE KEYS */;
/*!40000 ALTER TABLE "archivos" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.archivos_detalle_tickets
CREATE TABLE IF NOT EXISTS "archivos_detalle_tickets" (
	"id_archivo_detalle_ticket" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_detalle_ticket" UUID NULL DEFAULT NULL,
	"id_ticket" UUID NULL DEFAULT NULL,
	"id_archivo" UUID NOT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_archivo_detalle_ticket"),
	UNIQUE ("id_detalle_ticket", "id_archivo"),
	UNIQUE ("id_ticket", "id_archivo"),
	CONSTRAINT "archivos_dt_archivo_fk" FOREIGN KEY ("id_archivo") REFERENCES "archivos" ("id_archivo") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "archivos_dt_detalle_fk" FOREIGN KEY ("id_detalle_ticket") REFERENCES "detalle_tickets" ("id_detalle_ticket") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "archivos_dt_ticket_fk" FOREIGN KEY ("id_ticket") REFERENCES "tickets" ("id_ticket") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "archivos_dt_destino_chk" CHECK ((num_nonnulls(id_detalle_ticket, id_ticket) = 1))
)
CREATE INDEX "archivos_dt_detalle_idx" ON "" ("id_detalle_ticket");
CREATE INDEX "archivos_dt_ticket_idx" ON "" ("id_ticket");
CREATE INDEX "archivos_dt_archivo_idx" ON "" ("id_archivo");;

-- Volcando datos para la tabla basalto.archivos_detalle_tickets: -1 rows
/*!40000 ALTER TABLE "archivos_detalle_tickets" DISABLE KEYS */;
/*!40000 ALTER TABLE "archivos_detalle_tickets" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.comprobantes
CREATE TABLE IF NOT EXISTS "comprobantes" (
	"id_comprobante" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_partner" UUID NOT NULL,
	"id_archivo" UUID NULL DEFAULT NULL,
	"tipo" UNKNOWN NOT NULL,
	"letra" UNKNOWN NOT NULL,
	"punto_venta" VARCHAR(5) NOT NULL,
	"numero" VARCHAR(8) NOT NULL,
	"fecha_emision" DATE NOT NULL DEFAULT CURRENT_DATE,
	"total_sin_iva" NUMERIC(14,2) NOT NULL DEFAULT 0,
	"total_iva" NUMERIC(14,2) NOT NULL DEFAULT 0,
	"porcentaje_dto" NUMERIC(5,2) NOT NULL DEFAULT 0,
	"total" NUMERIC(14,2) NULL DEFAULT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_comprobante"),
	UNIQUE ("tipo", "letra", "punto_venta", "numero"),
	CONSTRAINT "comprobantes_archivo_fk" FOREIGN KEY ("id_archivo") REFERENCES "archivos" ("id_archivo") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "comprobantes_partner_fk" FOREIGN KEY ("id_partner") REFERENCES "partners" ("id_partner") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "comprobantes_punto_venta_chk" CHECK (((punto_venta)::text ~ '^[0-9]{1,5}$'::text)),
	CONSTRAINT "comprobantes_numero_chk" CHECK (((numero)::text ~ '^[0-9]{1,8}$'::text)),
	CONSTRAINT "comprobantes_dto_chk" CHECK (((porcentaje_dto >= (0)::numeric) AND (porcentaje_dto <= (100)::numeric)))
)
CREATE INDEX "comprobantes_partner_idx" ON "" ("id_partner", "fecha_emision");
CREATE INDEX "comprobantes_archivo_idx" ON "" ("id_archivo");;

-- Volcando datos para la tabla basalto.comprobantes: -1 rows
/*!40000 ALTER TABLE "comprobantes" DISABLE KEYS */;
/*!40000 ALTER TABLE "comprobantes" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.detalle_comprobantes
CREATE TABLE IF NOT EXISTS "detalle_comprobantes" (
	"id_detalle_comprobante" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_comprobante" UUID NOT NULL,
	"id_producto" UUID NOT NULL,
	"cantidad" NUMERIC(14,4) NOT NULL DEFAULT 1,
	"total_sin_iva" NUMERIC(14,2) NOT NULL DEFAULT 0,
	"porcentaje_iva" NUMERIC(5,2) NOT NULL DEFAULT 21,
	"total_iva" NUMERIC(14,2) NULL DEFAULT NULL,
	PRIMARY KEY ("id_detalle_comprobante"),
	CONSTRAINT "dc_comprobante_fk" FOREIGN KEY ("id_comprobante") REFERENCES "comprobantes" ("id_comprobante") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "dc_producto_fk" FOREIGN KEY ("id_producto") REFERENCES "productos" ("id_producto") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "dc_cantidad_chk" CHECK ((cantidad > (0)::numeric)),
	CONSTRAINT "dc_porcentaje_iva_chk" CHECK (((porcentaje_iva >= (0)::numeric) AND (porcentaje_iva <= (100)::numeric)))
)
CREATE INDEX "dc_comprobante_idx" ON "" ("id_comprobante");
CREATE INDEX "dc_producto_idx" ON "" ("id_producto");;

-- Volcando datos para la tabla basalto.detalle_comprobantes: -1 rows
/*!40000 ALTER TABLE "detalle_comprobantes" DISABLE KEYS */;
/*!40000 ALTER TABLE "detalle_comprobantes" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.detalle_tickets
CREATE TABLE IF NOT EXISTS "detalle_tickets" (
	"id_detalle_ticket" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_ticket" UUID NOT NULL,
	"id_citado" UUID NULL DEFAULT NULL,
	"id_autor" UUID NOT NULL,
	"descripcion" TEXT NOT NULL,
	"visibilidad" BOOLEAN NOT NULL DEFAULT true,
	"tipo_detalle" UNKNOWN NOT NULL DEFAULT 'mensaje',
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_detalle_ticket"),
	CONSTRAINT "detalle_tickets_autor_fk" FOREIGN KEY ("id_autor") REFERENCES "usuarios" ("id_usuario") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "detalle_tickets_citado_fk" FOREIGN KEY ("id_citado") REFERENCES "detalle_tickets" ("id_detalle_ticket") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "detalle_tickets_ticket_fk" FOREIGN KEY ("id_ticket") REFERENCES "tickets" ("id_ticket") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "detalle_tickets_autocita_chk" CHECK ((id_citado IS DISTINCT FROM id_detalle_ticket)),
	CONSTRAINT "detalle_tickets_descripcion_chk" CHECK ((btrim(descripcion) <> ''::text))
)
CREATE INDEX "detalle_tickets_ticket_idx" ON "" ("id_ticket", "fecha_creacion");
CREATE INDEX "detalle_tickets_citado_idx" ON "" ("id_citado");
CREATE INDEX "detalle_tickets_autor_idx" ON "" ("id_autor");;

-- Volcando datos para la tabla basalto.detalle_tickets: -1 rows
/*!40000 ALTER TABLE "detalle_tickets" DISABLE KEYS */;
/*!40000 ALTER TABLE "detalle_tickets" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.estados_tickets
CREATE TABLE IF NOT EXISTS "estados_tickets" (
	"id_estado_ticket" UUID NOT NULL DEFAULT gen_random_uuid(),
	"codigo" VARCHAR(20) NOT NULL,
	"descripcion" VARCHAR(60) NOT NULL,
	"orden" SMALLINT NOT NULL DEFAULT 0,
	"es_final" BOOLEAN NOT NULL DEFAULT false,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	PRIMARY KEY ("id_estado_ticket"),
	UNIQUE ("codigo")
);

-- Volcando datos para la tabla basalto.estados_tickets: -1 rows
/*!40000 ALTER TABLE "estados_tickets" DISABLE KEYS */;
INSERT INTO "estados_tickets" ("id_estado_ticket", "codigo", "descripcion", "orden", "es_final", "activo") VALUES
	('0d6e0749-f26b-42ab-b943-55be14cee657', 'nuevo', 'Nuevo', 10, 'false', 'true'),
	('570a2a75-c920-4a28-a47a-67e4a6127977', 'en_progreso', 'En progreso', 30, 'false', 'true'),
	('5f2cc37b-126d-41e7-bb6d-5a8301b134c0', 'cancelado', 'Cancelado', 70, 'true', 'true'),
	('6df035f1-b81c-4e7f-b261-c78acc3472ce', 'asignado', 'Asignado', 20, 'false', 'true'),
	('84616823-a0c5-4b3b-9dcd-64295000bfe5', 'cerrado', 'Cerrado', 60, 'true', 'true'),
	('964a3db4-5722-4ece-8805-2c5e32e51672', 'en_espera', 'En espera de cliente', 40, 'false', 'true'),
	('f6470088-d0d9-4840-b9fa-6c978d026f07', 'resuelto', 'Resuelto', 50, 'true', 'true');
/*!40000 ALTER TABLE "estados_tickets" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.listas_precios
CREATE TABLE IF NOT EXISTS "listas_precios" (
	"id_lista_precio" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_lista_base" UUID NULL DEFAULT NULL,
	"codigo" VARCHAR(10) NOT NULL,
	"descripcion" VARCHAR(60) NOT NULL,
	"valor_um" NUMERIC(14,2) NULL DEFAULT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_lista_precio"),
	UNIQUE ("codigo"),
	CONSTRAINT "listas_precios_base_fk" FOREIGN KEY ("id_lista_base") REFERENCES "listas_precios" ("id_lista_precio") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "listas_precios_autoref_chk" CHECK ((id_lista_base IS DISTINCT FROM id_lista_precio)),
	CONSTRAINT "listas_precios_valor_um_chk" CHECK (((valor_um IS NULL) OR (valor_um >= (0)::numeric)))
)
CREATE INDEX "listas_precios_base_idx" ON "" ("id_lista_base");;

-- Volcando datos para la tabla basalto.listas_precios: -1 rows
/*!40000 ALTER TABLE "listas_precios" DISABLE KEYS */;
INSERT INTO "listas_precios" ("id_lista_precio", "id_lista_base", "codigo", "descripcion", "valor_um", "activo", "fecha_creacion", "fecha_actualizacion") VALUES
	('7a15b9f0-0758-4769-8337-da70d93087bb', NULL, 'BASE', 'Lista base', 1.00, 'true', '2026-12-04 00:29:00.531229+00', '2026-12-04 00:29:00.531229+00');
/*!40000 ALTER TABLE "listas_precios" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.modulos
CREATE TABLE IF NOT EXISTS "modulos" (
	"id_modulo" UUID NOT NULL DEFAULT gen_random_uuid(),
	"codigo" VARCHAR(30) NOT NULL,
	"descripcion" VARCHAR(100) NOT NULL,
	"orden" SMALLINT NOT NULL DEFAULT 0,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	PRIMARY KEY ("id_modulo"),
	UNIQUE ("codigo")
);

-- Volcando datos para la tabla basalto.modulos: -1 rows
/*!40000 ALTER TABLE "modulos" DISABLE KEYS */;
INSERT INTO "modulos" ("id_modulo", "codigo", "descripcion", "orden", "activo") VALUES
	('0b451cd7-3f5e-4d6a-ac55-1c82b14c3255', 'comprobantes', 'Comprobantes y facturacion', 60, 'true'),
	('68fb8638-7f9b-4b25-859a-e6dda767569e', 'usuarios', 'Usuarios y accesos', 10, 'true'),
	('b5057418-bed3-4a96-b7ee-ef1a2952333d', 'partners', 'Clientes y proveedores', 20, 'true'),
	('c6ebff1e-68f4-4241-b30d-1e987e50fff8', 'archivos', 'Archivos adjuntos', 70, 'true'),
	('efa00f4c-bd90-4c00-9cfe-6618d0501cfc', 'tickets', 'Mesa de ayuda', 30, 'true'),
	('f2bd63d6-c781-467e-8a56-e514b395a9ea', 'productos', 'Productos y servicios', 40, 'true'),
	('ff9bf06c-9541-474b-9c25-e45db8f431a8', 'precios', 'Listas de precios', 50, 'true');
/*!40000 ALTER TABLE "modulos" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.partners
CREATE TABLE IF NOT EXISTS "partners" (
	"id_partner" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_usuario_contacto" UUID NULL DEFAULT NULL,
	"id_tipo_partner" UUID NOT NULL,
	"id_lista_precio" UUID NOT NULL,
	"codigo" VARCHAR(8) NOT NULL,
	"razon_social" TEXT NOT NULL,
	"cuit" VARCHAR(11) NULL DEFAULT NULL,
	"telefono" VARCHAR(20) NULL DEFAULT NULL,
	"mail" TEXT NULL DEFAULT NULL,
	"condicion_iva" UNKNOWN NULL DEFAULT NULL,
	"origen" VARCHAR(45) NULL DEFAULT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"potencial" BOOLEAN NOT NULL DEFAULT false,
	"clasificacion" UNKNOWN NOT NULL,
	"fecha_alta" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_baja" TIMESTAMPTZ NULL DEFAULT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_partner"),
	UNIQUE ("codigo"),
	UNIQUE ("cuit"),
	CONSTRAINT "partners_lista_precio_fk" FOREIGN KEY ("id_lista_precio") REFERENCES "listas_precios" ("id_lista_precio") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "partners_tipo_fk" FOREIGN KEY ("id_tipo_partner") REFERENCES "tipos_partners" ("id_tipo_partner") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "partners_contacto_fk" FOREIGN KEY ("id_partner", "id_usuario_contacto") REFERENCES "usuarios_clientes" ("id_cliente", "id_usuario_cliente") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "partners_razon_social_chk" CHECK ((btrim(razon_social) <> ''::text)),
	CONSTRAINT "partners_cuit_chk" CHECK (((cuit IS NULL) OR ((cuit)::text ~ '^[0-9]{11}$'::text))),
	CONSTRAINT "partners_mail_chk" CHECK (((mail IS NULL) OR (mail ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text))),
	CONSTRAINT "partners_baja_chk" CHECK (((fecha_baja IS NULL) OR (fecha_baja >= fecha_alta))),
	CONSTRAINT "partners_activo_baja_chk" CHECK ((activo = (fecha_baja IS NULL)))
)
CREATE INDEX "partners_tipo_idx" ON "" ("id_tipo_partner");
CREATE INDEX "partners_lista_precio_idx" ON "" ("id_lista_precio");
CREATE INDEX "partners_contacto_idx" ON "" ("id_usuario_contacto", "id_partner");
CREATE INDEX "partners_clasificacion_idx" ON "" ("clasificacion");;

-- Volcando datos para la tabla basalto.partners: -1 rows
/*!40000 ALTER TABLE "partners" DISABLE KEYS */;
/*!40000 ALTER TABLE "partners" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.permisos
CREATE TABLE IF NOT EXISTS "permisos" (
	"id_permiso" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_modulo" UUID NOT NULL,
	"nombre" VARCHAR(60) NOT NULL,
	PRIMARY KEY ("id_permiso"),
	UNIQUE ("id_modulo", "nombre"),
	CONSTRAINT "permisos_modulo_fk" FOREIGN KEY ("id_modulo") REFERENCES "modulos" ("id_modulo") ON UPDATE NO ACTION ON DELETE CASCADE
)
CREATE INDEX "permisos_modulo_idx" ON "" ("id_modulo");;

-- Volcando datos para la tabla basalto.permisos: -1 rows
/*!40000 ALTER TABLE "permisos" DISABLE KEYS */;
INSERT INTO "permisos" ("id_permiso", "id_modulo", "nombre") VALUES
	('0a914dff-0da4-4c60-9752-c970552ceb49', 'c6ebff1e-68f4-4241-b30d-1e987e50fff8', 'acceso'),
	('0b35b00c-cdf9-4188-8b2f-b80017d16b97', 'b5057418-bed3-4a96-b7ee-ef1a2952333d', 'acceso'),
	('50a8ec56-8c33-4803-8958-a5a77d9db0d5', '0b451cd7-3f5e-4d6a-ac55-1c82b14c3255', 'acceso'),
	('8ec46a8c-f4b7-464a-b474-f3faed032579', 'ff9bf06c-9541-474b-9c25-e45db8f431a8', 'acceso'),
	('970a6ebe-511e-45d1-a4bf-4e1a515ac096', '68fb8638-7f9b-4b25-859a-e6dda767569e', 'acceso'),
	('ca36ffe3-5dac-4101-a936-68e57094dea5', 'efa00f4c-bd90-4c00-9cfe-6618d0501cfc', 'acceso'),
	('ea9d27c8-60c8-42a8-9862-40726a13057e', 'f2bd63d6-c781-467e-8a56-e514b395a9ea', 'acceso');
/*!40000 ALTER TABLE "permisos" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.productos
CREATE TABLE IF NOT EXISTS "productos" (
	"id_producto" UUID NOT NULL DEFAULT gen_random_uuid(),
	"codigo" VARCHAR(15) NOT NULL,
	"descripcion" TEXT NOT NULL,
	"unidad_medida" VARCHAR(45) NOT NULL DEFAULT 'unidad',
	"tipo" UNKNOWN NOT NULL DEFAULT 'servicio',
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"venta" BIT NOT NULL DEFAULT '0',
	"compra" BIT NOT NULL DEFAULT '0',
	"inventario" BIT NOT NULL DEFAULT '0',
	PRIMARY KEY ("id_producto"),
	UNIQUE ("codigo"),
	CONSTRAINT "productos_descripcion_chk" CHECK ((btrim(descripcion) <> ''::text))
)
CREATE INDEX "productos_tipo_idx" ON "" ("tipo");;

-- Volcando datos para la tabla basalto.productos: -1 rows
/*!40000 ALTER TABLE "productos" DISABLE KEYS */;
/*!40000 ALTER TABLE "productos" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.productos_listas_precios
CREATE TABLE IF NOT EXISTS "productos_listas_precios" (
	"id_producto_lista_precio" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_producto" UUID NOT NULL,
	"id_lista_precio" UUID NOT NULL,
	"cantidad_um" NUMERIC(14,4) NOT NULL DEFAULT 0,
	"precio" NUMERIC(14,2) NULL DEFAULT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"porcentaje_descuento" DOUBLE PRECISION NULL DEFAULT '0',
	"fecha_inicio_descuento" TIMESTAMPTZ NULL DEFAULT NULL,
	"fecha_fin_descuento" TIMESTAMPTZ NULL DEFAULT NULL,
	PRIMARY KEY ("id_producto_lista_precio"),
	UNIQUE ("id_producto", "id_lista_precio"),
	CONSTRAINT "plp_lista_precio_fk" FOREIGN KEY ("id_lista_precio") REFERENCES "listas_precios" ("id_lista_precio") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "plp_producto_fk" FOREIGN KEY ("id_producto") REFERENCES "productos" ("id_producto") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "plp_cantidad_chk" CHECK ((cantidad_um >= (0)::numeric)),
	CONSTRAINT "plp_precio_chk" CHECK (((precio IS NULL) OR (precio >= (0)::numeric)))
)
CREATE INDEX "plp_producto_idx" ON "" ("id_producto");
CREATE INDEX "plp_lista_precio_idx" ON "" ("id_lista_precio");;

-- Volcando datos para la tabla basalto.productos_listas_precios: -1 rows
/*!40000 ALTER TABLE "productos_listas_precios" DISABLE KEYS */;
/*!40000 ALTER TABLE "productos_listas_precios" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.roles
CREATE TABLE IF NOT EXISTS "roles" (
	"id_rol" UUID NOT NULL DEFAULT gen_random_uuid(),
	"nombre" VARCHAR(60) NOT NULL,
	"descripcion" VARCHAR(150) NULL DEFAULT NULL,
	PRIMARY KEY ("id_rol"),
	UNIQUE ("nombre")
);

-- Volcando datos para la tabla basalto.roles: -1 rows
/*!40000 ALTER TABLE "roles" DISABLE KEYS */;
INSERT INTO "roles" ("id_rol", "nombre", "descripcion") VALUES
	('3708ded1-9df8-4d5d-831e-b09e3585c080', 'administrativo', 'Partners, productos, precios y comprobantes'),
	('3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', 'administrador', 'Acceso total al sistema'),
	('4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', 'agente', 'Atiende tickets y gestiona su cartera de clientes'),
	('ef7d70b0-a212-4fde-baa3-617fcce310b8', 'usuario_cliente', 'Usuario externo: solo sus propios tickets');
/*!40000 ALTER TABLE "roles" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.roles_permisos
CREATE TABLE IF NOT EXISTS "roles_permisos" (
	"id_rol_permiso" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_rol" UUID NOT NULL,
	"id_permiso" UUID NOT NULL,
	"lectura" BOOLEAN NOT NULL DEFAULT false,
	"escritura" BOOLEAN NOT NULL DEFAULT false,
	PRIMARY KEY ("id_rol_permiso"),
	UNIQUE ("id_rol", "id_permiso"),
	CONSTRAINT "roles_permisos_permiso_fk" FOREIGN KEY ("id_permiso") REFERENCES "permisos" ("id_permiso") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "roles_permisos_rol_fk" FOREIGN KEY ("id_rol") REFERENCES "roles" ("id_rol") ON UPDATE NO ACTION ON DELETE CASCADE
);
CREATE INDEX "roles_permisos_permiso_idx" ON "" ("id_permiso");
CREATE INDEX "roles_permisos_rol_idx" ON "" ("id_rol");;

-- Volcando datos para la tabla basalto.roles_permisos: -1 rows
/*!40000 ALTER TABLE "roles_permisos" DISABLE KEYS */;
INSERT INTO "roles_permisos" ("id_rol_permiso", "id_rol", "id_permiso", "lectura", "escritura") VALUES
	('04a7acb0-26b5-459f-9447-031721778b90', '3708ded1-9df8-4d5d-831e-b09e3585c080', '0a914dff-0da4-4c60-9752-c970552ceb49', 'true', 'true'),
	('169479a1-7af0-4f6c-a328-89d7a2273930', '4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', 'ea9d27c8-60c8-42a8-9862-40726a13057e', 'true', 'false'),
	('1ae47cc9-128e-4141-948d-1b35f91d2a05', '3708ded1-9df8-4d5d-831e-b09e3585c080', '0b35b00c-cdf9-4188-8b2f-b80017d16b97', 'true', 'true'),
	('2c7db2ab-5574-4009-8d0c-d69efdc4f628', '4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', '0a914dff-0da4-4c60-9752-c970552ceb49', 'true', 'true'),
	('3cd23647-24a8-4e05-8b75-8f9bd1b12f28', 'ef7d70b0-a212-4fde-baa3-617fcce310b8', '0a914dff-0da4-4c60-9752-c970552ceb49', 'true', 'true'),
	('3cdf1731-8cb8-4cf5-abc9-70e16e23dcbd', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', '8ec46a8c-f4b7-464a-b474-f3faed032579', 'true', 'true'),
	('48268abb-8a7f-4f23-bc1e-63a615c8ecc0', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', '0b35b00c-cdf9-4188-8b2f-b80017d16b97', 'true', 'true'),
	('604c17e7-aeea-44a7-98ba-0ea4e6c415ac', '3708ded1-9df8-4d5d-831e-b09e3585c080', '8ec46a8c-f4b7-464a-b474-f3faed032579', 'true', 'true'),
	('6ab364ea-c82e-4f9f-9423-67c6e4101444', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', '970a6ebe-511e-45d1-a4bf-4e1a515ac096', 'true', 'true'),
	('7144d8c5-5feb-4264-88e4-8ea286df89cf', '3708ded1-9df8-4d5d-831e-b09e3585c080', '50a8ec56-8c33-4803-8958-a5a77d9db0d5', 'true', 'true'),
	('7d9fe30b-5d67-445d-a9ab-b3a4d2fb8fff', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', '0a914dff-0da4-4c60-9752-c970552ceb49', 'true', 'true'),
	('7e1d1a3d-757c-4f1b-972b-dce2c9a7ea2c', 'ef7d70b0-a212-4fde-baa3-617fcce310b8', 'ca36ffe3-5dac-4101-a936-68e57094dea5', 'true', 'true'),
	('7f205022-0013-4112-a937-3aeca84cb953', '4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', '0b35b00c-cdf9-4188-8b2f-b80017d16b97', 'true', 'false'),
	('b0771764-caae-45d8-a263-49f935ea5ae0', '3708ded1-9df8-4d5d-831e-b09e3585c080', 'ca36ffe3-5dac-4101-a936-68e57094dea5', 'true', 'false'),
	('bb7657b1-950e-464d-a98a-a9c316ee0014', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', 'ca36ffe3-5dac-4101-a936-68e57094dea5', 'true', 'true'),
	('d2f8c3d3-8d57-4597-a167-666bbe409097', '4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', 'ca36ffe3-5dac-4101-a936-68e57094dea5', 'true', 'true'),
	('d713673b-c630-491b-8586-b7ec56256fba', '4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13', '8ec46a8c-f4b7-464a-b474-f3faed032579', 'true', 'false'),
	('e0b1968b-035d-4e16-8549-6ed5a02793cc', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', '50a8ec56-8c33-4803-8958-a5a77d9db0d5', 'true', 'true'),
	('e0d72882-1c07-47fd-9e69-b60badcddc4c', '3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3', 'ea9d27c8-60c8-42a8-9862-40726a13057e', 'true', 'true'),
	('e59dfc10-988d-4d2d-8dd4-c710c32d55df', '3708ded1-9df8-4d5d-831e-b09e3585c080', 'ea9d27c8-60c8-42a8-9862-40726a13057e', 'true', 'true');
/*!40000 ALTER TABLE "roles_permisos" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.tickets
CREATE TABLE IF NOT EXISTS "tickets" (
	"id_ticket" UUID NOT NULL DEFAULT gen_random_uuid(),
	"numero" BIGINT NOT NULL,
	"id_agente" UUID NULL DEFAULT NULL,
	"id_usuario_cliente" UUID NULL DEFAULT NULL,
	"id_cliente" UUID NOT NULL,
	"id_estado_ticket" UUID NOT NULL,
	"titulo" VARCHAR(150) NOT NULL,
	"descripcion" TEXT NOT NULL,
	"prioridad" UNKNOWN NOT NULL DEFAULT 'media',
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_cierre" TIMESTAMPTZ NULL DEFAULT NULL,
	PRIMARY KEY ("id_ticket"),
	UNIQUE ("numero"),
	CONSTRAINT "tickets_agente_fk" FOREIGN KEY ("id_agente") REFERENCES "agentes" ("id_agente") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "tickets_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "partners" ("id_partner") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "tickets_estado_fk" FOREIGN KEY ("id_estado_ticket") REFERENCES "estados_tickets" ("id_estado_ticket") ON UPDATE NO ACTION ON DELETE RESTRICT,
	CONSTRAINT "tickets_usuario_cliente_fk" FOREIGN KEY ("id_cliente", "id_usuario_cliente") REFERENCES "usuarios_clientes" ("id_cliente", "id_usuario_cliente") ON UPDATE NO ACTION ON DELETE SET NULL,
	CONSTRAINT "tickets_titulo_chk" CHECK ((btrim((titulo)::text) <> ''::text)),
	CONSTRAINT "tickets_cierre_chk" CHECK (((fecha_cierre IS NULL) OR (fecha_cierre >= fecha_creacion)))
)
CREATE INDEX "tickets_cliente_idx" ON "" ("id_cliente");
CREATE INDEX "tickets_agente_idx" ON "" ("id_agente");
CREATE INDEX "tickets_usuario_cliente_idx" ON "" ("id_usuario_cliente", "id_cliente");
CREATE INDEX "tickets_estado_idx" ON "" ("id_estado_ticket");
CREATE INDEX "tickets_abiertos_idx" ON "" ("id_agente", "fecha_creacion");;

-- Volcando datos para la tabla basalto.tickets: -1 rows
/*!40000 ALTER TABLE "tickets" DISABLE KEYS */;
/*!40000 ALTER TABLE "tickets" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.tipos_partners
CREATE TABLE IF NOT EXISTS "tipos_partners" (
	"id_tipo_partner" UUID NOT NULL DEFAULT gen_random_uuid(),
	"codigo" VARCHAR(20) NOT NULL,
	"descripcion" VARCHAR(60) NOT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	PRIMARY KEY ("id_tipo_partner"),
	UNIQUE ("codigo")
);

-- Volcando datos para la tabla basalto.tipos_partners: -1 rows
/*!40000 ALTER TABLE "tipos_partners" DISABLE KEYS */;
INSERT INTO "tipos_partners" ("id_tipo_partner", "codigo", "descripcion", "activo") VALUES
	('1ee37f30-b8b4-465a-b79d-9619010641e5', 'empresa', 'Empresa', 'true'),
	('3cedc562-8ca0-4704-bb64-75edf8a2b91e', 'revendedor', 'Revendedor', 'true'),
	('b924c177-20a6-41a9-92ea-f571b7a4a286', 'organismo', 'Organismo publico', 'true'),
	('c386f4f1-c3a8-483c-8bba-b274782b780d', 'proveedor_srv', 'Proveedor de servicios', 'true'),
	('c43560b7-544e-439d-ac5d-0fa452601ee8', 'particular', 'Particular', 'true'),
	('e68e4877-e153-4de2-a269-21eeb8774284', 'pyme', 'PyME', 'true');
/*!40000 ALTER TABLE "tipos_partners" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.usuarios
CREATE TABLE IF NOT EXISTS "usuarios" (
	"id_usuario" UUID NOT NULL DEFAULT gen_random_uuid(),
	"email" TEXT NOT NULL,
	"contrasena_hash" TEXT NOT NULL,
	"nombre" VARCHAR(120) NOT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	"fecha_actualizacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_usuario"),
	CONSTRAINT "usuarios_email_chk" CHECK ((email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text)),
	CONSTRAINT "usuarios_nombre_chk" CHECK ((btrim((nombre)::text) <> ''::text))
);

-- Volcando datos para la tabla basalto.usuarios: -1 rows
/*!40000 ALTER TABLE "usuarios" DISABLE KEYS */;
/*!40000 ALTER TABLE "usuarios" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.usuarios_clientes
CREATE TABLE IF NOT EXISTS "usuarios_clientes" (
	"id_usuario_cliente" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_cliente" UUID NOT NULL,
	"id_usuario" UUID NOT NULL,
	"activo" BOOLEAN NOT NULL DEFAULT true,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_usuario_cliente"),
	UNIQUE ("id_cliente", "id_usuario"),
	UNIQUE ("id_usuario_cliente", "id_cliente"),
	CONSTRAINT "usuarios_clientes_cliente_fk" FOREIGN KEY ("id_cliente") REFERENCES "partners" ("id_partner") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "usuarios_clientes_usuario_fk" FOREIGN KEY ("id_usuario") REFERENCES "usuarios" ("id_usuario") ON UPDATE NO ACTION ON DELETE CASCADE
)
CREATE INDEX "usuarios_clientes_cliente_idx" ON "" ("id_cliente");
CREATE INDEX "usuarios_clientes_usuario_idx" ON "" ("id_usuario");;

-- Volcando datos para la tabla basalto.usuarios_clientes: -1 rows
/*!40000 ALTER TABLE "usuarios_clientes" DISABLE KEYS */;
/*!40000 ALTER TABLE "usuarios_clientes" ENABLE KEYS */;

-- Volcando estructura para tabla basalto.usuarios_roles
CREATE TABLE IF NOT EXISTS "usuarios_roles" (
	"id_usuario_rol" UUID NOT NULL DEFAULT gen_random_uuid(),
	"id_usuario" UUID NOT NULL,
	"id_rol" UUID NOT NULL,
	"fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY ("id_usuario_rol"),
	UNIQUE ("id_usuario", "id_rol"),
	CONSTRAINT "usuarios_roles_rol_fk" FOREIGN KEY ("id_rol") REFERENCES "roles" ("id_rol") ON UPDATE NO ACTION ON DELETE CASCADE,
	CONSTRAINT "usuarios_roles_usuario_fk" FOREIGN KEY ("id_usuario") REFERENCES "usuarios" ("id_usuario") ON UPDATE NO ACTION ON DELETE CASCADE
)
CREATE INDEX "usuarios_roles_usuario_idx" ON "" ("id_usuario");
CREATE INDEX "usuarios_roles_rol_idx" ON "" ("id_rol");;

-- Volcando datos para la tabla basalto.usuarios_roles: -1 rows
/*!40000 ALTER TABLE "usuarios_roles" DISABLE KEYS */;
/*!40000 ALTER TABLE "usuarios_roles" ENABLE KEYS */;

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;
