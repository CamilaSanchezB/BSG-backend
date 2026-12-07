--
-- PostgreSQL database dump
--

\restrict f6i951jXx5HdZPjfzj6LBzfz2jFbvkwbUVlqSaomEKcZUYnbJH4mJS3pZEGhIYy

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.6

-- Started on 2026-12-07 13:59:43

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- TOC entry 6 (class 2615 OID 16385)
-- Name: basalto; Type: SCHEMA; Schema: -; Owner: basalto
--

CREATE SCHEMA basalto;


ALTER SCHEMA basalto OWNER TO basalto;

--
-- TOC entry 967 (class 1247 OID 25334)
-- Name: clasificacion_lista_precio; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.clasificacion_lista_precio AS ENUM (
    'cliente',
    'proveedor'
);


ALTER TYPE basalto.clasificacion_lista_precio OWNER TO basalto;

--
-- TOC entry 880 (class 1247 OID 16396)
-- Name: clasificacion_partner; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.clasificacion_partner AS ENUM (
    'cliente',
    'proveedor'
);


ALTER TYPE basalto.clasificacion_partner OWNER TO basalto;

--
-- TOC entry 877 (class 1247 OID 16387)
-- Name: condicion_iva; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.condicion_iva AS ENUM (
    'responsable inscripto',
    'monotributista',
    'consumidor final',
    'exento'
);


ALTER TYPE basalto.condicion_iva OWNER TO basalto;

--
-- TOC entry 886 (class 1247 OID 16422)
-- Name: letra_comprobante; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.letra_comprobante AS ENUM (
    'A',
    'B',
    'C',
    'E',
    'M',
    'X'
);


ALTER TYPE basalto.letra_comprobante OWNER TO basalto;

--
-- TOC entry 895 (class 1247 OID 16450)
-- Name: prioridad_ticket; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.prioridad_ticket AS ENUM (
    'baja',
    'media',
    'alta',
    'critica'
);


ALTER TYPE basalto.prioridad_ticket OWNER TO basalto;

--
-- TOC entry 883 (class 1247 OID 16402)
-- Name: tipo_comprobante; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.tipo_comprobante AS ENUM (
    'PPTO',
    'R',
    'FC',
    'FCE',
    'NC',
    'NCE',
    'ND',
    'RC',
    'OP'
);


ALTER TYPE basalto.tipo_comprobante OWNER TO basalto;

--
-- TOC entry 892 (class 1247 OID 16442)
-- Name: tipo_detalle_ticket; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.tipo_detalle_ticket AS ENUM (
    'mensaje',
    'comentario',
    'resolucion'
);


ALTER TYPE basalto.tipo_detalle_ticket OWNER TO basalto;

--
-- TOC entry 889 (class 1247 OID 16436)
-- Name: tipo_producto; Type: TYPE; Schema: basalto; Owner: basalto
--

CREATE TYPE basalto.tipo_producto AS ENUM (
    'articulo',
    'servicio'
);


ALTER TYPE basalto.tipo_producto OWNER TO basalto;

--
-- TOC entry 244 (class 1255 OID 16459)
-- Name: set_fecha_actualizacion(); Type: FUNCTION; Schema: basalto; Owner: basalto
--

CREATE FUNCTION basalto.set_fecha_actualizacion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.fecha_actualizacion := now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION basalto.set_fecha_actualizacion() OWNER TO basalto;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 226 (class 1259 OID 16576)
-- Name: agentes; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.agentes (
    id_agente uuid DEFAULT gen_random_uuid() NOT NULL,
    id_usuario uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY basalto.agentes ALTER COLUMN id_agente SET (pg_attver=29326624);
ALTER TABLE ONLY basalto.agentes ALTER COLUMN id_usuario SET (pg_attver=29326624);
ALTER TABLE ONLY basalto.agentes ALTER COLUMN activo SET (pg_attver=29326624);
ALTER TABLE ONLY basalto.agentes ALTER COLUMN fecha_creacion SET (pg_attver=29326624);


ALTER TABLE basalto.agentes OWNER TO basalto;

--
-- TOC entry 231 (class 1259 OID 16716)
-- Name: agentes_clientes; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.agentes_clientes (
    id_agente_cliente uuid DEFAULT gen_random_uuid() NOT NULL,
    id_agente uuid NOT NULL,
    id_cliente uuid NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY basalto.agentes_clientes ALTER COLUMN id_agente_cliente SET (pg_attver=29522896);
ALTER TABLE ONLY basalto.agentes_clientes ALTER COLUMN id_agente SET (pg_attver=29522896);
ALTER TABLE ONLY basalto.agentes_clientes ALTER COLUMN id_cliente SET (pg_attver=29522896);
ALTER TABLE ONLY basalto.agentes_clientes ALTER COLUMN fecha_creacion SET (pg_attver=29522896);


ALTER TABLE basalto.agentes_clientes OWNER TO basalto;

--
-- TOC entry 236 (class 1259 OID 16850)
-- Name: archivos; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.archivos (
    id_archivo uuid DEFAULT gen_random_uuid() NOT NULL,
    id_propietario uuid,
    nombre character varying(255) NOT NULL,
    ruta text NOT NULL,
    mime_type character varying(120),
    tamano_bytes bigint,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT archivos_tamano_chk CHECK (((tamano_bytes IS NULL) OR (tamano_bytes >= 0)))
);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN id_archivo SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN id_propietario SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN nombre SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN ruta SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN mime_type SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN tamano_bytes SET (pg_attver=29710152);
ALTER TABLE ONLY basalto.archivos ALTER COLUMN fecha_creacion SET (pg_attver=29710152);


ALTER TABLE basalto.archivos OWNER TO basalto;

--
-- TOC entry 3907 (class 0 OID 0)
-- Dependencies: 236
-- Name: COLUMN archivos.ruta; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.archivos.ruta IS 'Ruta o key del objeto en el storage (filesystem o S3).';


--
-- TOC entry 237 (class 1259 OID 16872)
-- Name: archivos_detalle_tickets; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.archivos_detalle_tickets (
    id_archivo_detalle_ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    id_detalle_ticket uuid,
    id_ticket uuid,
    id_archivo uuid NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT archivos_dt_destino_chk CHECK ((num_nonnulls(id_detalle_ticket, id_ticket) = 1))
);
ALTER TABLE ONLY basalto.archivos_detalle_tickets ALTER COLUMN id_archivo_detalle_ticket SET (pg_attver=29749888);
ALTER TABLE ONLY basalto.archivos_detalle_tickets ALTER COLUMN id_detalle_ticket SET (pg_attver=29749888);
ALTER TABLE ONLY basalto.archivos_detalle_tickets ALTER COLUMN id_ticket SET (pg_attver=29749888);
ALTER TABLE ONLY basalto.archivos_detalle_tickets ALTER COLUMN id_archivo SET (pg_attver=29749888);
ALTER TABLE ONLY basalto.archivos_detalle_tickets ALTER COLUMN fecha_creacion SET (pg_attver=29749888);


ALTER TABLE basalto.archivos_detalle_tickets OWNER TO basalto;

--
-- TOC entry 240 (class 1259 OID 16962)
-- Name: comprobantes; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.comprobantes (
    id_comprobante uuid DEFAULT gen_random_uuid() NOT NULL,
    id_partner uuid NOT NULL,
    id_archivo uuid,
    tipo basalto.tipo_comprobante NOT NULL,
    letra basalto.letra_comprobante NOT NULL,
    punto_venta character varying(5) NOT NULL,
    numero character varying(8) NOT NULL,
    fecha_emision date DEFAULT CURRENT_DATE NOT NULL,
    total_sin_iva numeric(14,2) DEFAULT 0 NOT NULL,
    total_iva numeric(14,2) DEFAULT 0 NOT NULL,
    porcentaje_dto numeric(5,2) DEFAULT 0 NOT NULL,
    total numeric(14,2) GENERATED ALWAYS AS ((total_sin_iva + total_iva)) STORED,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT comprobantes_dto_chk CHECK (((porcentaje_dto >= (0)::numeric) AND (porcentaje_dto <= (100)::numeric))),
    CONSTRAINT comprobantes_numero_chk CHECK (((numero)::text ~ '^[0-9]{1,8}$'::text)),
    CONSTRAINT comprobantes_punto_venta_chk CHECK (((punto_venta)::text ~ '^[0-9]{1,5}$'::text))
);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN id_comprobante SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN id_partner SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN id_archivo SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN tipo SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN letra SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN punto_venta SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN numero SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN fecha_emision SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN total_sin_iva SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN total_iva SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN porcentaje_dto SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN total SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN fecha_creacion SET (pg_attver=29872128);
ALTER TABLE ONLY basalto.comprobantes ALTER COLUMN fecha_actualizacion SET (pg_attver=29872128);


ALTER TABLE basalto.comprobantes OWNER TO basalto;

--
-- TOC entry 3908 (class 0 OID 0)
-- Dependencies: 240
-- Name: COLUMN comprobantes.total; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.comprobantes.total IS 'Columna calculada: total_sin_iva + total_iva.';


--
-- TOC entry 241 (class 1259 OID 17005)
-- Name: detalle_comprobantes; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.detalle_comprobantes (
    id_detalle_comprobante uuid DEFAULT gen_random_uuid() NOT NULL,
    id_comprobante uuid NOT NULL,
    id_producto uuid NOT NULL,
    cantidad numeric(14,4) DEFAULT 1 NOT NULL,
    total_sin_iva numeric(14,2) DEFAULT 0 NOT NULL,
    porcentaje_iva numeric(5,2) DEFAULT 21 NOT NULL,
    total_iva numeric(14,2) GENERATED ALWAYS AS (round(((total_sin_iva * porcentaje_iva) / (100)::numeric), 2)) STORED,
    CONSTRAINT dc_cantidad_chk CHECK ((cantidad > (0)::numeric)),
    CONSTRAINT dc_porcentaje_iva_chk CHECK (((porcentaje_iva >= (0)::numeric) AND (porcentaje_iva <= (100)::numeric)))
);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN id_detalle_comprobante SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN id_comprobante SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN id_producto SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN cantidad SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN total_sin_iva SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN porcentaje_iva SET (pg_attver=29930640);
ALTER TABLE ONLY basalto.detalle_comprobantes ALTER COLUMN total_iva SET (pg_attver=29930640);


ALTER TABLE basalto.detalle_comprobantes OWNER TO basalto;

--
-- TOC entry 235 (class 1259 OID 16809)
-- Name: detalle_tickets; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.detalle_tickets (
    id_detalle_ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    id_ticket uuid NOT NULL,
    id_citado uuid,
    id_autor uuid NOT NULL,
    descripcion text NOT NULL,
    visibilidad boolean DEFAULT true NOT NULL,
    tipo_detalle basalto.tipo_detalle_ticket DEFAULT 'mensaje'::basalto.tipo_detalle_ticket NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT detalle_tickets_autocita_chk CHECK ((id_citado IS DISTINCT FROM id_detalle_ticket)),
    CONSTRAINT detalle_tickets_descripcion_chk CHECK ((btrim(descripcion) <> ''::text))
);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN id_detalle_ticket SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN id_ticket SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN id_citado SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN id_autor SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN descripcion SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN visibilidad SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN tipo_detalle SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN fecha_creacion SET (pg_attver=29654408);
ALTER TABLE ONLY basalto.detalle_tickets ALTER COLUMN fecha_actualizacion SET (pg_attver=29654408);


ALTER TABLE basalto.detalle_tickets OWNER TO basalto;

--
-- TOC entry 3909 (class 0 OID 0)
-- Dependencies: 235
-- Name: COLUMN detalle_tickets.id_citado; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.detalle_tickets.id_citado IS 'Detalle al que responde (hilo de conversacion).';


--
-- TOC entry 3910 (class 0 OID 0)
-- Dependencies: 235
-- Name: COLUMN detalle_tickets.visibilidad; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.detalle_tickets.visibilidad IS 'true = visible para el cliente; false = solo interno.';


--
-- TOC entry 232 (class 1259 OID 16741)
-- Name: estados_tickets; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.estados_tickets (
    id_estado_ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(20) NOT NULL,
    descripcion character varying(60) NOT NULL,
    orden smallint DEFAULT 0 NOT NULL,
    es_final boolean DEFAULT false NOT NULL,
    activo boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN id_estado_ticket SET (pg_attver=29553544);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN codigo SET (pg_attver=29553544);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN descripcion SET (pg_attver=29553544);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN orden SET (pg_attver=29553544);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN es_final SET (pg_attver=29553544);
ALTER TABLE ONLY basalto.estados_tickets ALTER COLUMN activo SET (pg_attver=29553544);


ALTER TABLE basalto.estados_tickets OWNER TO basalto;

--
-- TOC entry 3911 (class 0 OID 0)
-- Dependencies: 232
-- Name: COLUMN estados_tickets.es_final; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.estados_tickets.es_final IS 'true = estado terminal (cerrado/cancelado); la app completa fecha_cierre.';


--
-- TOC entry 242 (class 1259 OID 17058)
-- Name: invitaciones_usuario; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.invitaciones_usuario (
    id_invitacion uuid DEFAULT gen_random_uuid() NOT NULL,
    id_usuario uuid NOT NULL,
    token_hash character(64) NOT NULL,
    fecha_expiracion timestamp with time zone NOT NULL,
    fecha_uso timestamp with time zone,
    id_emisor uuid,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invitaciones_expiracion_chk CHECK ((fecha_expiracion > fecha_creacion)),
    CONSTRAINT invitaciones_token_chk CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT invitaciones_uso_chk CHECK (((fecha_uso IS NULL) OR (fecha_uso >= fecha_creacion)))
);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN id_invitacion SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN id_usuario SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN token_hash SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN fecha_expiracion SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN fecha_uso SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN id_emisor SET (pg_attver=36017376);
ALTER TABLE ONLY basalto.invitaciones_usuario ALTER COLUMN fecha_creacion SET (pg_attver=36017376);


ALTER TABLE basalto.invitaciones_usuario OWNER TO basalto;

--
-- TOC entry 3912 (class 0 OID 0)
-- Dependencies: 242
-- Name: TABLE invitaciones_usuario; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON TABLE basalto.invitaciones_usuario IS 'Invitaciones de un solo uso para que un usuario nuevo defina su contrasena.';


--
-- TOC entry 3913 (class 0 OID 0)
-- Dependencies: 242
-- Name: COLUMN invitaciones_usuario.token_hash; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.invitaciones_usuario.token_hash IS 'SHA-256 hex del token. El token en claro no se guarda en ningun lado.';


--
-- TOC entry 228 (class 1259 OID 16608)
-- Name: listas_precios; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.listas_precios (
    id_lista_precio uuid DEFAULT gen_random_uuid() NOT NULL,
    id_lista_base uuid,
    codigo character varying(10) NOT NULL,
    descripcion character varying(60) NOT NULL,
    valor_um numeric(14,2),
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    clasificacion basalto.clasificacion_lista_precio NOT NULL,
    CONSTRAINT listas_precios_autoref_chk CHECK ((id_lista_base IS DISTINCT FROM id_lista_precio)),
    CONSTRAINT listas_precios_valor_um_chk CHECK (((valor_um IS NULL) OR (valor_um >= (0)::numeric)))
);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN id_lista_precio SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN id_lista_base SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN codigo SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN descripcion SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN valor_um SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN activo SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN fecha_creacion SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN fecha_actualizacion SET (pg_attver=29367536);
ALTER TABLE ONLY basalto.listas_precios ALTER COLUMN clasificacion SET (pg_attver=37127000);


ALTER TABLE basalto.listas_precios OWNER TO basalto;

--
-- TOC entry 3914 (class 0 OID 0)
-- Dependencies: 228
-- Name: COLUMN listas_precios.id_lista_base; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.listas_precios.id_lista_base IS 'Lista de la que hereda precios. Relacion permanente: un cambio en la base se refleja en las hijas, salvo en los productos que la hija sobreescriba con su propia fila.';


--
-- TOC entry 3915 (class 0 OID 0)
-- Dependencies: 228
-- Name: COLUMN listas_precios.valor_um; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.listas_precios.valor_um IS 'Factor que se aplica sobre los precios heredados de la lista base.';


--
-- TOC entry 3916 (class 0 OID 0)
-- Dependencies: 228
-- Name: COLUMN listas_precios.clasificacion; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.listas_precios.clasificacion IS 'cliente = lista de venta (productos con venta=true); proveedor = lista de compra (compra=true).';


--
-- TOC entry 221 (class 1259 OID 16482)
-- Name: modulos; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.modulos (
    id_modulo uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(30) NOT NULL,
    descripcion character varying(100) NOT NULL,
    orden smallint DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY basalto.modulos ALTER COLUMN id_modulo SET (pg_attver=29210320);
ALTER TABLE ONLY basalto.modulos ALTER COLUMN codigo SET (pg_attver=29210320);
ALTER TABLE ONLY basalto.modulos ALTER COLUMN descripcion SET (pg_attver=29210320);
ALTER TABLE ONLY basalto.modulos ALTER COLUMN orden SET (pg_attver=29210320);
ALTER TABLE ONLY basalto.modulos ALTER COLUMN activo SET (pg_attver=29210320);


ALTER TABLE basalto.modulos OWNER TO basalto;

--
-- TOC entry 3917 (class 0 OID 0)
-- Dependencies: 221
-- Name: TABLE modulos; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON TABLE basalto.modulos IS 'Modulos funcionales (tickets, partners, facturacion, ...).';


--
-- TOC entry 229 (class 1259 OID 16634)
-- Name: partners; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.partners (
    id_partner uuid DEFAULT gen_random_uuid() NOT NULL,
    id_usuario_contacto uuid,
    id_tipo_partner uuid NOT NULL,
    id_lista_precio uuid NOT NULL,
    codigo character varying(8) NOT NULL,
    razon_social text NOT NULL,
    cuit character varying(11),
    telefono character varying(20),
    mail text,
    condicion_iva basalto.condicion_iva,
    origen character varying(45),
    activo boolean DEFAULT true NOT NULL,
    potencial boolean DEFAULT false NOT NULL,
    clasificacion basalto.clasificacion_partner NOT NULL,
    fecha_alta timestamp with time zone DEFAULT now() NOT NULL,
    fecha_baja timestamp with time zone,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT partners_activo_baja_chk CHECK ((activo = (fecha_baja IS NULL))),
    CONSTRAINT partners_baja_chk CHECK (((fecha_baja IS NULL) OR (fecha_baja >= fecha_alta))),
    CONSTRAINT partners_cuit_chk CHECK (((cuit IS NULL) OR ((cuit)::text ~ '^[0-9]{11}$'::text))),
    CONSTRAINT partners_mail_chk CHECK (((mail IS NULL) OR (mail ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text))),
    CONSTRAINT partners_razon_social_chk CHECK ((btrim(razon_social) <> ''::text))
);
ALTER TABLE ONLY basalto.partners ALTER COLUMN id_partner SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN id_usuario_contacto SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN id_tipo_partner SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN id_lista_precio SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN codigo SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN razon_social SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN cuit SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN telefono SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN mail SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN condicion_iva SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN origen SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN activo SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN potencial SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN clasificacion SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN fecha_alta SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN fecha_baja SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN fecha_creacion SET (pg_attver=29403616);
ALTER TABLE ONLY basalto.partners ALTER COLUMN fecha_actualizacion SET (pg_attver=29403616);


ALTER TABLE basalto.partners OWNER TO basalto;

--
-- TOC entry 3918 (class 0 OID 0)
-- Dependencies: 229
-- Name: COLUMN partners.id_usuario_contacto; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.partners.id_usuario_contacto IS 'Contacto principal; la FK compuesta obliga a que pertenezca a este mismo partner.';


--
-- TOC entry 3919 (class 0 OID 0)
-- Dependencies: 229
-- Name: COLUMN partners.potencial; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.partners.potencial IS 'true = prospecto, aun no convertido en partner operativo.';


--
-- TOC entry 222 (class 1259 OID 16497)
-- Name: permisos; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.permisos (
    id_permiso uuid DEFAULT gen_random_uuid() NOT NULL,
    id_modulo uuid NOT NULL,
    nombre character varying(60) NOT NULL
);
ALTER TABLE ONLY basalto.permisos ALTER COLUMN id_permiso SET (pg_attver=29228464);
ALTER TABLE ONLY basalto.permisos ALTER COLUMN id_modulo SET (pg_attver=29228464);
ALTER TABLE ONLY basalto.permisos ALTER COLUMN nombre SET (pg_attver=29228464);


ALTER TABLE basalto.permisos OWNER TO basalto;

--
-- TOC entry 238 (class 1259 OID 16903)
-- Name: productos; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.productos (
    id_producto uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(15) NOT NULL,
    descripcion text NOT NULL,
    tipo basalto.tipo_producto DEFAULT 'servicio'::basalto.tipo_producto NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    venta boolean DEFAULT false NOT NULL,
    compra boolean DEFAULT false NOT NULL,
    inventario boolean DEFAULT false NOT NULL,
    id_unidad_medida uuid NOT NULL,
    CONSTRAINT productos_descripcion_chk CHECK ((btrim(descripcion) <> ''::text)),
    CONSTRAINT productos_servicio_inventario_chk CHECK ((NOT ((tipo = 'servicio'::basalto.tipo_producto) AND inventario)))
);
ALTER TABLE ONLY basalto.productos ALTER COLUMN id_producto SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN codigo SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN descripcion SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN tipo SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN activo SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN fecha_creacion SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN fecha_actualizacion SET (pg_attver=29793440);
ALTER TABLE ONLY basalto.productos ALTER COLUMN venta SET (pg_attver=36590824);
ALTER TABLE ONLY basalto.productos ALTER COLUMN compra SET (pg_attver=36831816);
ALTER TABLE ONLY basalto.productos ALTER COLUMN inventario SET (pg_attver=36879928);
ALTER TABLE ONLY basalto.productos ALTER COLUMN id_unidad_medida SET (pg_attver=37003008);


ALTER TABLE basalto.productos OWNER TO basalto;

--
-- TOC entry 3920 (class 0 OID 0)
-- Dependencies: 238
-- Name: COLUMN productos.venta; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.productos.venta IS 'Se puede vender (entra en comprobantes de cliente y listas de precios).';


--
-- TOC entry 3921 (class 0 OID 0)
-- Dependencies: 238
-- Name: COLUMN productos.compra; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.productos.compra IS 'Se puede comprar (entra en comprobantes de proveedor).';


--
-- TOC entry 3922 (class 0 OID 0)
-- Dependencies: 238
-- Name: COLUMN productos.inventario; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.productos.inventario IS 'Se stockea. Incompatible con tipo = servicio.';


--
-- TOC entry 239 (class 1259 OID 16930)
-- Name: productos_listas_precios; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.productos_listas_precios (
    id_producto_lista_precio uuid DEFAULT gen_random_uuid() NOT NULL,
    id_producto uuid NOT NULL,
    id_lista_precio uuid NOT NULL,
    cantidad_um numeric(14,4) DEFAULT 0 NOT NULL,
    precio numeric(14,2),
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    porcentaje_descuento double precision DEFAULT '0'::double precision,
    fecha_inicio_descuento timestamp with time zone,
    fecha_fin_descuento timestamp with time zone,
    CONSTRAINT plp_cantidad_chk CHECK ((cantidad_um >= (0)::numeric)),
    CONSTRAINT plp_precio_chk CHECK (((precio IS NULL) OR (precio >= (0)::numeric)))
);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN id_producto_lista_precio SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN id_producto SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN id_lista_precio SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN cantidad_um SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN precio SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN fecha_creacion SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN fecha_actualizacion SET (pg_attver=29833160);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN porcentaje_descuento SET (pg_attver=31231144);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN fecha_inicio_descuento SET (pg_attver=31232856);
ALTER TABLE ONLY basalto.productos_listas_precios ALTER COLUMN fecha_fin_descuento SET (pg_attver=31233488);


ALTER TABLE basalto.productos_listas_precios OWNER TO basalto;

--
-- TOC entry 3923 (class 0 OID 0)
-- Dependencies: 239
-- Name: COLUMN productos_listas_precios.cantidad_um; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.productos_listas_precios.cantidad_um IS 'Cantidad de unidades de medida de la lista que cuesta el producto.';


--
-- TOC entry 223 (class 1259 OID 16514)
-- Name: roles; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.roles (
    id_rol uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre character varying(60) NOT NULL,
    descripcion character varying(200) NOT NULL,
    es_del_sistema boolean DEFAULT false NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT roles_nombre_chk CHECK (((nombre)::text ~ '^[a-z][a-z0-9_]{2,39}$'::text))
);
ALTER TABLE ONLY basalto.roles ALTER COLUMN id_rol SET (pg_attver=29249368);
ALTER TABLE ONLY basalto.roles ALTER COLUMN nombre SET (pg_attver=29249368);
ALTER TABLE ONLY basalto.roles ALTER COLUMN descripcion SET (pg_attver=36426416);
ALTER TABLE ONLY basalto.roles ALTER COLUMN es_del_sistema SET (pg_attver=36426416);
ALTER TABLE ONLY basalto.roles ALTER COLUMN fecha_creacion SET (pg_attver=36426416);
ALTER TABLE ONLY basalto.roles ALTER COLUMN fecha_actualizacion SET (pg_attver=36426416);


ALTER TABLE basalto.roles OWNER TO basalto;

--
-- TOC entry 3924 (class 0 OID 0)
-- Dependencies: 223
-- Name: COLUMN roles.es_del_sistema; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.roles.es_del_sistema IS 'Andamiaje del sistema: no se borra ni se renombra, pero sus permisos si se editan.';


--
-- TOC entry 3925 (class 0 OID 0)
-- Dependencies: 223
-- Name: COLUMN roles.fecha_actualizacion; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.roles.fecha_actualizacion IS 'Testigo de concurrencia optimista del PATCH, igual que en tickets.';


--
-- TOC entry 224 (class 1259 OID 16524)
-- Name: roles_permisos; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.roles_permisos (
    id_rol_permiso uuid DEFAULT gen_random_uuid() NOT NULL,
    id_rol uuid NOT NULL,
    id_permiso uuid NOT NULL,
    lectura boolean DEFAULT false NOT NULL,
    escritura boolean DEFAULT false NOT NULL
);
ALTER TABLE ONLY basalto.roles_permisos ALTER COLUMN id_rol_permiso SET (pg_attver=29262696);
ALTER TABLE ONLY basalto.roles_permisos ALTER COLUMN id_rol SET (pg_attver=29262696);
ALTER TABLE ONLY basalto.roles_permisos ALTER COLUMN id_permiso SET (pg_attver=29262696);
ALTER TABLE ONLY basalto.roles_permisos ALTER COLUMN lectura SET (pg_attver=29262696);
ALTER TABLE ONLY basalto.roles_permisos ALTER COLUMN escritura SET (pg_attver=29262696);


ALTER TABLE basalto.roles_permisos OWNER TO basalto;

--
-- TOC entry 234 (class 1259 OID 16759)
-- Name: tickets; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.tickets (
    id_ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    numero bigint NOT NULL,
    id_agente uuid,
    id_usuario_cliente uuid,
    id_cliente uuid NOT NULL,
    id_estado_ticket uuid NOT NULL,
    titulo character varying(150) NOT NULL,
    descripcion text NOT NULL,
    prioridad basalto.prioridad_ticket DEFAULT 'media'::basalto.prioridad_ticket NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_cierre timestamp with time zone,
    CONSTRAINT tickets_cierre_chk CHECK (((fecha_cierre IS NULL) OR (fecha_cierre >= fecha_creacion))),
    CONSTRAINT tickets_titulo_chk CHECK ((btrim((titulo)::text) <> ''::text))
);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN id_ticket SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN numero SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN id_agente SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN id_usuario_cliente SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN id_cliente SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN id_estado_ticket SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN titulo SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN descripcion SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN prioridad SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN fecha_creacion SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN fecha_actualizacion SET (pg_attver=29577488);
ALTER TABLE ONLY basalto.tickets ALTER COLUMN fecha_cierre SET (pg_attver=29577488);


ALTER TABLE basalto.tickets OWNER TO basalto;

--
-- TOC entry 3926 (class 0 OID 0)
-- Dependencies: 234
-- Name: COLUMN tickets.numero; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.tickets.numero IS 'Numero correlativo visible al usuario. No es la clave primaria.';


--
-- TOC entry 233 (class 1259 OID 16758)
-- Name: tickets_numero_seq; Type: SEQUENCE; Schema: basalto; Owner: basalto
--

ALTER TABLE basalto.tickets ALTER COLUMN numero ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME basalto.tickets_numero_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- TOC entry 227 (class 1259 OID 16595)
-- Name: tipos_partners; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.tipos_partners (
    id_tipo_partner uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(20) NOT NULL,
    descripcion character varying(60) NOT NULL,
    activo boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY basalto.tipos_partners ALTER COLUMN id_tipo_partner SET (pg_attver=29351320);
ALTER TABLE ONLY basalto.tipos_partners ALTER COLUMN codigo SET (pg_attver=29351320);
ALTER TABLE ONLY basalto.tipos_partners ALTER COLUMN descripcion SET (pg_attver=29351320);
ALTER TABLE ONLY basalto.tipos_partners ALTER COLUMN activo SET (pg_attver=29351320);


ALTER TABLE basalto.tipos_partners OWNER TO basalto;

--
-- TOC entry 243 (class 1259 OID 25294)
-- Name: unidades_medida; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.unidades_medida (
    id_unidad_medida uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(15) NOT NULL,
    descripcion character varying(60) NOT NULL,
    simbolo character varying(10) NOT NULL,
    orden smallint DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    es_del_sistema boolean DEFAULT false NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT unidades_codigo_chk CHECK (((codigo)::text ~ '^[a-z][a-z0-9_]{0,14}$'::text)),
    CONSTRAINT unidades_descripcion_chk CHECK ((btrim((descripcion)::text) <> ''::text)),
    CONSTRAINT unidades_simbolo_chk CHECK ((btrim((simbolo)::text) <> ''::text))
);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN id_unidad_medida SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN codigo SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN descripcion SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN simbolo SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN orden SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN activo SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN es_del_sistema SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN fecha_creacion SET (pg_attver=36932360);
ALTER TABLE ONLY basalto.unidades_medida ALTER COLUMN fecha_actualizacion SET (pg_attver=36932360);


ALTER TABLE basalto.unidades_medida OWNER TO basalto;

--
-- TOC entry 3927 (class 0 OID 0)
-- Dependencies: 243
-- Name: TABLE unidades_medida; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON TABLE basalto.unidades_medida IS 'Catalogo cerrado de unidades de medida de productos.';


--
-- TOC entry 220 (class 1259 OID 16460)
-- Name: usuarios; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.usuarios (
    id_usuario uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    contrasena_hash text NOT NULL,
    nombre character varying(120) NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_actualizacion timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT usuarios_email_chk CHECK ((email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text)),
    CONSTRAINT usuarios_nombre_chk CHECK ((btrim((nombre)::text) <> ''::text))
);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN id_usuario SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN email SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN contrasena_hash SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN nombre SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN activo SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN fecha_creacion SET (pg_attver=29176552);
ALTER TABLE ONLY basalto.usuarios ALTER COLUMN fecha_actualizacion SET (pg_attver=29176552);


ALTER TABLE basalto.usuarios OWNER TO basalto;

--
-- TOC entry 3928 (class 0 OID 0)
-- Dependencies: 220
-- Name: TABLE usuarios; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON TABLE basalto.usuarios IS 'Usuarios del sistema: internos (agentes) y externos (de cliente).';


--
-- TOC entry 3929 (class 0 OID 0)
-- Dependencies: 220
-- Name: COLUMN usuarios.contrasena_hash; Type: COMMENT; Schema: basalto; Owner: basalto
--

COMMENT ON COLUMN basalto.usuarios.contrasena_hash IS 'Hash de la contrasena (bcrypt/argon2). Nunca texto plano.';


--
-- TOC entry 230 (class 1259 OID 16682)
-- Name: usuarios_clientes; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.usuarios_clientes (
    id_usuario_cliente uuid DEFAULT gen_random_uuid() NOT NULL,
    id_cliente uuid NOT NULL,
    id_usuario uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY basalto.usuarios_clientes ALTER COLUMN id_usuario_cliente SET (pg_attver=29475632);
ALTER TABLE ONLY basalto.usuarios_clientes ALTER COLUMN id_cliente SET (pg_attver=29475632);
ALTER TABLE ONLY basalto.usuarios_clientes ALTER COLUMN id_usuario SET (pg_attver=29475632);
ALTER TABLE ONLY basalto.usuarios_clientes ALTER COLUMN activo SET (pg_attver=29475632);
ALTER TABLE ONLY basalto.usuarios_clientes ALTER COLUMN fecha_creacion SET (pg_attver=29475632);


ALTER TABLE basalto.usuarios_clientes OWNER TO basalto;

--
-- TOC entry 225 (class 1259 OID 16551)
-- Name: usuarios_roles; Type: TABLE; Schema: basalto; Owner: basalto
--

CREATE TABLE basalto.usuarios_roles (
    id_usuario_rol uuid DEFAULT gen_random_uuid() NOT NULL,
    id_usuario uuid NOT NULL,
    id_rol uuid NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY basalto.usuarios_roles ALTER COLUMN id_usuario_rol SET (pg_attver=29293888);
ALTER TABLE ONLY basalto.usuarios_roles ALTER COLUMN id_usuario SET (pg_attver=29293888);
ALTER TABLE ONLY basalto.usuarios_roles ALTER COLUMN id_rol SET (pg_attver=29293888);
ALTER TABLE ONLY basalto.usuarios_roles ALTER COLUMN fecha_creacion SET (pg_attver=29293888);


ALTER TABLE basalto.usuarios_roles OWNER TO basalto;

--
-- TOC entry 3883 (class 0 OID 16576)
-- Dependencies: 226
-- Data for Name: agentes; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.agentes (id_agente, id_usuario, activo, fecha_creacion) FROM stdin;
01c1b41f-1282-4d70-a4ed-291b95fc97ef	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	t	2026-12-04 01:02:11.711939+00
2c34eca6-1fc9-48e4-9014-54fbb6135736	a9b4d5ec-c40a-42c8-8c65-5914e679544c	t	2026-12-04 15:33:24.108209+00
231c6fa7-334d-4adc-adc9-c7aad4eea181	92f998bd-0ab8-41a1-b5cd-13e96813da98	t	2026-12-04 15:49:02.384617+00
e24b74a9-9c6d-452d-bb8c-510b9819936b	a61f6070-795f-4fda-a010-fcd0fd802c1c	t	2026-12-04 21:46:14.246177+00
829b2b1d-9d1d-44e3-8474-1279c1ef89ac	f2811228-980d-49e2-88f0-1176afee841a	t	2026-12-04 21:46:30.941938+00
9fccff13-ee3d-40e7-9ed0-658921922817	89d78914-4c85-4226-960d-12c2cb2cf568	t	2026-12-04 21:56:53.501045+00
d2cd468e-d3ef-4058-8deb-536ba5b72a98	a7ddec71-aace-4bf9-a88d-d4efdd3195d4	t	2026-12-07 02:21:33.581823+00
f01adda8-c1b8-4770-b1e6-943475a04d0f	9c2027ce-8c44-4d79-ad2d-b33fb093bb84	t	2026-12-07 16:45:12.392316+00
0f13c14f-7432-46f8-a32e-30286d4239fb	7006a65f-bea7-4381-b213-9f4dbeaa43b4	t	2026-12-07 16:45:53.410644+00
d0053629-c422-46cf-b81e-dc649fc0c0e3	f203d7a5-9161-4549-b43b-f296beab4ab2	t	2026-12-07 16:45:59.537268+00
\.


--
-- TOC entry 3888 (class 0 OID 16716)
-- Dependencies: 231
-- Data for Name: agentes_clientes; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.agentes_clientes (id_agente_cliente, id_agente, id_cliente, fecha_creacion) FROM stdin;
\.


--
-- TOC entry 3893 (class 0 OID 16850)
-- Dependencies: 236
-- Data for Name: archivos; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.archivos (id_archivo, id_propietario, nombre, ruta, mime_type, tamano_bytes, fecha_creacion) FROM stdin;
4cd096db-d976-47b5-afb4-7cee55e7acc1	da59f7d4-23d7-41a3-8298-bf3c256f9289	delcliente.pdf	_pendientes/f44242b2-98e9-45a0-bba6-38cd3c9d8bb4.pdf	application/pdf	15	2026-12-07 02:52:41.035401+00
802b38e6-8f97-435c-8110-378529ab94df	92f998bd-0ab8-41a1-b5cd-13e96813da98	real.pdf	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/5aa51e3e-e54b-4563-bbbb-1796b9c86548/802b38e6-8f97-435c-8110-378529ab94df.pdf	application/pdf	15	2026-12-07 02:52:40.969393+00
85aa5127-fa35-47d1-935e-33e02da9ca26	92f998bd-0ab8-41a1-b5cd-13e96813da98	captura.png	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/5aa51e3e-e54b-4563-bbbb-1796b9c86548/85aa5127-fa35-47d1-935e-33e02da9ca26.png	image/png	16	2026-12-07 02:52:40.992838+00
88dcb85f-6162-4ea3-b081-3add079eda5b	92f998bd-0ab8-41a1-b5cd-13e96813da98	pagina.html	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/5aa51e3e-e54b-4563-bbbb-1796b9c86548/88dcb85f-6162-4ea3-b081-3add079eda5b.txt	text/plain	38	2026-12-07 02:52:41.021764+00
505c3d5d-5262-40fe-bc0b-d8819be1b559	92f998bd-0ab8-41a1-b5cd-13e96813da98	datos.csv	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/5aa51e3e-e54b-4563-bbbb-1796b9c86548/505c3d5d-5262-40fe-bc0b-d8819be1b559.csv	text/csv	34	2026-12-07 02:52:41.008167+00
eb4d2304-520a-4c06-81a7-52b4c00d6d8d	92f998bd-0ab8-41a1-b5cd-13e96813da98	ajeno.pdf	clientes/OTROP_f8133164-9270-4e41-b201-aed194245c95/tickets/ad196b14-93d8-4fd7-91ce-d0c223a84fdc/eb4d2304-520a-4c06-81a7-52b4c00d6d8d.pdf	application/pdf	15	2026-12-07 02:52:41.346828+00
9af156ab-616c-43dc-9d35-57bcf72294a3	92f998bd-0ab8-41a1-b5cd-13e96813da98	LISTADO-TARJETA.pdf	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/42006719-ef84-4ad5-9e2d-13c151119001/9af156ab-616c-43dc-9d35-57bcf72294a3.pdf	application/pdf	175051	2026-12-07 02:53:57.242747+00
ad4c7d36-625e-4bbf-9358-9f654628e43f	92f998bd-0ab8-41a1-b5cd-13e96813da98	Recibo.pdf	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/42006719-ef84-4ad5-9e2d-13c151119001/ad4c7d36-625e-4bbf-9358-9f654628e43f.pdf	application/pdf	196240	2026-12-07 02:54:19.798447+00
11111111-1111-4111-8111-111111111111	92f998bd-0ab8-41a1-b5cd-13e96813da98	factura-test.pdf	clientes/ACMEP_prueba/comprobantes/factura-test.pdf	application/pdf	17	2026-12-07 10:44:51.734194+00
37fa7349-04d4-41fd-b64a-0cab67eb5e66	da59f7d4-23d7-41a3-8298-bf3c256f9289	delcliente.pdf	_pendientes/08a7e512-cc2d-428c-950a-bde817bb8165.pdf	application/pdf	15	2026-12-07 16:44:51.796704+00
6a0ad3dc-9d11-444d-96db-7721140f6930	92f998bd-0ab8-41a1-b5cd-13e96813da98	real.pdf	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/f68638af-49ad-4002-a6fb-933ead1aa30b/6a0ad3dc-9d11-444d-96db-7721140f6930.pdf	application/pdf	15	2026-12-07 16:44:51.73176+00
e11f087a-8bf6-442f-826d-6023ea7a1b93	92f998bd-0ab8-41a1-b5cd-13e96813da98	captura.png	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/f68638af-49ad-4002-a6fb-933ead1aa30b/e11f087a-8bf6-442f-826d-6023ea7a1b93.png	image/png	16	2026-12-07 16:44:51.745955+00
28d6032d-8bbe-4cbd-91bb-da13a1ac1368	92f998bd-0ab8-41a1-b5cd-13e96813da98	pagina.html	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/f68638af-49ad-4002-a6fb-933ead1aa30b/28d6032d-8bbe-4cbd-91bb-da13a1ac1368.txt	text/plain	38	2026-12-07 16:44:51.780767+00
de8f4dd3-54c1-44bb-9f87-47704d46ac98	92f998bd-0ab8-41a1-b5cd-13e96813da98	datos.csv	clientes/ACMEP_1b81ee00-7609-46ed-9a61-c5c0fcd66bf9/tickets/f68638af-49ad-4002-a6fb-933ead1aa30b/de8f4dd3-54c1-44bb-9f87-47704d46ac98.csv	text/csv	34	2026-12-07 16:44:51.764712+00
eec3fc7f-4930-472c-9e3d-e16cf8af9f9f	92f998bd-0ab8-41a1-b5cd-13e96813da98	ajeno.pdf	clientes/OTROP_f8133164-9270-4e41-b201-aed194245c95/tickets/f6269f97-37fd-49c1-946c-aaa1119b40cf/eec3fc7f-4930-472c-9e3d-e16cf8af9f9f.pdf	application/pdf	15	2026-12-07 16:44:52.015882+00
\.


--
-- TOC entry 3894 (class 0 OID 16872)
-- Dependencies: 237
-- Data for Name: archivos_detalle_tickets; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.archivos_detalle_tickets (id_archivo_detalle_ticket, id_detalle_ticket, id_ticket, id_archivo, fecha_creacion) FROM stdin;
f9c8d2fb-9eb9-49d8-ba8b-ae9fcd2ca4d3	\N	5aa51e3e-e54b-4563-bbbb-1796b9c86548	802b38e6-8f97-435c-8110-378529ab94df	2026-12-07 02:52:41.094318+00
cf176c26-fa46-4ea0-b5f9-d404ff24ac62	\N	5aa51e3e-e54b-4563-bbbb-1796b9c86548	85aa5127-fa35-47d1-935e-33e02da9ca26	2026-12-07 02:52:41.094318+00
db525795-e253-4353-a351-e12b0822d106	4fdb3cb0-9049-4382-8554-6253cb14ba3b	\N	88dcb85f-6162-4ea3-b081-3add079eda5b	2026-12-07 02:52:41.211685+00
3540d8b2-bf77-4ef2-bfcf-72d4ff619dcc	b7d123e2-6f8e-47f7-9475-bab8c88073b4	\N	505c3d5d-5262-40fe-bc0b-d8819be1b559	2026-12-07 02:52:41.231964+00
6edccf0a-a60e-4587-af63-e2ae8067fd4b	\N	ad196b14-93d8-4fd7-91ce-d0c223a84fdc	eb4d2304-520a-4c06-81a7-52b4c00d6d8d	2026-12-07 02:52:41.356038+00
0fa6ce93-36dd-4d65-ba18-a7742878223c	\N	42006719-ef84-4ad5-9e2d-13c151119001	9af156ab-616c-43dc-9d35-57bcf72294a3	2026-12-07 02:53:57.270319+00
90dc86df-e3a5-4363-8011-9e3affdde7e8	cbe397bc-d332-4325-8528-a310dc76f77e	\N	ad4c7d36-625e-4bbf-9358-9f654628e43f	2026-12-07 02:54:19.822074+00
44ef4d4d-ec91-486b-a2d0-775acfb940ec	\N	f68638af-49ad-4002-a6fb-933ead1aa30b	6a0ad3dc-9d11-444d-96db-7721140f6930	2026-12-07 16:44:51.819216+00
7fdfbb38-6fff-4518-bd65-731e7622f3f8	\N	f68638af-49ad-4002-a6fb-933ead1aa30b	e11f087a-8bf6-442f-826d-6023ea7a1b93	2026-12-07 16:44:51.819216+00
f8acdc23-f885-49c1-bae4-52ec7ac3a6ad	2be9d10e-42f9-4701-9362-ad93f37798c7	\N	28d6032d-8bbe-4cbd-91bb-da13a1ac1368	2026-12-07 16:44:51.907816+00
d1f5a8b4-80dd-4d95-9194-80f5594a72fd	cb7e4b86-2134-4fb8-97ab-fff932153102	\N	de8f4dd3-54c1-44bb-9f87-47704d46ac98	2026-12-07 16:44:51.922541+00
f13cfda5-2840-422e-8e40-e808530c6ff7	\N	f6269f97-37fd-49c1-946c-aaa1119b40cf	eec3fc7f-4930-472c-9e3d-e16cf8af9f9f	2026-12-07 16:44:52.028234+00
\.


--
-- TOC entry 3897 (class 0 OID 16962)
-- Dependencies: 240
-- Data for Name: comprobantes; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.comprobantes (id_comprobante, id_partner, id_archivo, tipo, letra, punto_venta, numero, fecha_emision, total_sin_iva, total_iva, porcentaje_dto, fecha_creacion, fecha_actualizacion) FROM stdin;
22222222-2222-4222-8222-222222222222	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	11111111-1111-4111-8111-111111111111	FC	A	00001	00000042	2026-12-07	1000.00	210.00	0.00	2026-12-07 10:44:51.739252+00	2026-12-07 16:44:50.579584+00
\.


--
-- TOC entry 3898 (class 0 OID 17005)
-- Dependencies: 241
-- Data for Name: detalle_comprobantes; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.detalle_comprobantes (id_detalle_comprobante, id_comprobante, id_producto, cantidad, total_sin_iva, porcentaje_iva) FROM stdin;
\.


--
-- TOC entry 3892 (class 0 OID 16809)
-- Dependencies: 235
-- Data for Name: detalle_tickets; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.detalle_tickets (id_detalle_ticket, id_ticket, id_citado, id_autor, descripcion, visibilidad, tipo_detalle, fecha_creacion, fecha_actualizacion) FROM stdin;
305b8e4b-154e-4bc8-83c9-6f5abcf8d4b8	c664b9d9-08cd-40fb-97a2-4efe646f2f38	\N	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	Ya revisamos el acceso, probá de nuevo.	t	mensaje	2026-12-04 01:12:43.590152+00	2026-12-04 15:56:20.009825+00
da303147-6ed7-48f2-9eaf-7d045c8015b0	c664b9d9-08cd-40fb-97a2-4efe646f2f38	\N	da59f7d4-23d7-41a3-8298-bf3c256f9289	Sigue sin funcionar, me da el mismo error.	t	mensaje	2026-12-04 01:27:43.590152+00	2026-12-04 15:56:20.009825+00
61fc5a5f-9cdf-4fee-b343-db2c2239e98f	c664b9d9-08cd-40fb-97a2-4efe646f2f38	\N	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	Nota interna: el cliente tiene la licencia vencida. No se lo comuniques todavía, primero lo valida comercial.	f	comentario	2026-12-04 01:14:43.590152+00	2026-12-04 15:56:20.009825+00
9e19cac2-4a84-4653-bbb8-62ee09bafcbd	3e9c1cb8-ca13-48e7-af37-3ae5a79a38fa	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	hola	t	mensaje	2026-12-04 15:58:41.37745+00	2026-12-04 15:58:41.37745+00
eeaf4bcf-e31b-46d9-91c7-a34e8e17dd2e	3e9c1cb8-ca13-48e7-af37-3ae5a79a38fa	9e19cac2-4a84-4653-bbb8-62ee09bafcbd	92f998bd-0ab8-41a1-b5cd-13e96813da98	test	t	mensaje	2026-12-04 15:58:47.256661+00	2026-12-04 15:58:47.256661+00
cfe538ca-3a03-4b8d-b82b-01706c76fbd1	c664b9d9-08cd-40fb-97a2-4efe646f2f38	\N	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	Nota interna de prueba: la licencia del cliente vence el mes que viene.	f	mensaje	2026-12-04 15:58:47.65256+00	2026-12-04 15:58:47.65256+00
995519d0-735e-4a55-ac26-e7eadd1516eb	c664b9d9-08cd-40fb-97a2-4efe646f2f38	da303147-6ed7-48f2-9eaf-7d045c8015b0	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	Probamos de nuevo y el acceso ya funciona. Avisanos si te vuelve a pasar.	t	mensaje	2026-12-04 15:59:28.601495+00	2026-12-04 15:59:28.601495+00
eaf2bd45-ac6d-4ef7-9dd4-5961c4fc229a	a65904aa-ce66-4d63-ab37-d51802e9e08f	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	probá de nuevo	t	mensaje	2026-12-04 16:06:24.623774+00	2026-12-04 16:06:24.623774+00
7d17ffe6-8325-496f-8d3a-dd95356cd53f	a65904aa-ce66-4d63-ab37-d51802e9e08f	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	aaaaaaaaaaaaaaaa	f	mensaje	2026-12-04 16:06:33.641045+00	2026-12-04 16:06:33.641045+00
4fdb3cb0-9049-4382-8554-6253cb14ba3b	5aa51e3e-e54b-4563-bbbb-1796b9c86548	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	Nota interna con adjunto	f	mensaje	2026-12-07 02:52:41.211685+00	2026-12-07 02:52:41.211685+00
b7d123e2-6f8e-47f7-9475-bab8c88073b4	5aa51e3e-e54b-4563-bbbb-1796b9c86548	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	Mensaje publico con adjunto	t	mensaje	2026-12-07 02:52:41.231964+00	2026-12-07 02:52:41.231964+00
cbe397bc-d332-4325-8528-a310dc76f77e	42006719-ef84-4ad5-9e2d-13c151119001	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	test	t	mensaje	2026-12-07 02:54:19.822074+00	2026-12-07 02:54:19.822074+00
8f16a6f1-d262-4e27-a4bb-f0c9c63b8998	5aa51e3e-e54b-4563-bbbb-1796b9c86548	b7d123e2-6f8e-47f7-9475-bab8c88073b4	da59f7d4-23d7-41a3-8298-bf3c256f9289	test citado	t	mensaje	2026-12-07 03:57:12.657085+00	2026-12-07 03:57:12.657085+00
2be9d10e-42f9-4701-9362-ad93f37798c7	f68638af-49ad-4002-a6fb-933ead1aa30b	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	Nota interna con adjunto	f	mensaje	2026-12-07 16:44:51.907816+00	2026-12-07 16:44:51.907816+00
cb7e4b86-2134-4fb8-97ab-fff932153102	f68638af-49ad-4002-a6fb-933ead1aa30b	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	Mensaje publico con adjunto	t	mensaje	2026-12-07 16:44:51.922541+00	2026-12-07 16:44:51.922541+00
\.


--
-- TOC entry 3889 (class 0 OID 16741)
-- Dependencies: 232
-- Data for Name: estados_tickets; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.estados_tickets (id_estado_ticket, codigo, descripcion, orden, es_final, activo) FROM stdin;
0d6e0749-f26b-42ab-b943-55be14cee657	nuevo	Nuevo	10	f	t
6df035f1-b81c-4e7f-b261-c78acc3472ce	asignado	Asignado	20	f	t
570a2a75-c920-4a28-a47a-67e4a6127977	en_progreso	En progreso	30	f	t
964a3db4-5722-4ece-8805-2c5e32e51672	en_espera	En espera de cliente	40	f	t
84616823-a0c5-4b3b-9dcd-64295000bfe5	cerrado	Cerrado	60	t	t
5f2cc37b-126d-41e7-bb6d-5a8301b134c0	cancelado	Cancelado	70	t	t
f6470088-d0d9-4840-b9fa-6c978d026f07	resuelto	Resuelto	50	f	t
\.


--
-- TOC entry 3899 (class 0 OID 17058)
-- Dependencies: 242
-- Data for Name: invitaciones_usuario; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.invitaciones_usuario (id_invitacion, id_usuario, token_hash, fecha_expiracion, fecha_uso, id_emisor, fecha_creacion) FROM stdin;
bea67a82-202c-4048-8df0-9609d7598ddb	a61f6070-795f-4fda-a010-fcd0fd802c1c	a65a614f4059606a603c7bc5b939754bbf048adb8283ba75c93b10b69b886bb9	2026-12-07 21:46:14.246177+00	2026-12-04 21:46:14.438296+00	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-04 21:46:14.246177+00
c4b7bbf2-2891-4e22-b2e0-ebc66d77ba68	f2811228-980d-49e2-88f0-1176afee841a	8e5e74d108a35b91e62e016f1a2776a26a41c305e0e51449e576db134e7e6a1c	2026-12-07 21:46:30.941938+00	2026-12-04 21:46:31.029198+00	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-04 21:46:30.941938+00
9ed65eb1-149b-494f-9a5c-c392ad93dc5c	89d78914-4c85-4226-960d-12c2cb2cf568	7e41811f36208c4a888173c382dc7d6b87a6f8aa491e8db25f965f014bf90a91	2026-12-07 21:56:53.501045+00	2026-12-04 21:57:34.858071+00	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-04 21:56:53.501045+00
b39300fb-dd42-4e15-a6a6-693d668878f6	a7ddec71-aace-4bf9-a88d-d4efdd3195d4	91cb92fbdfa89f15757ec90a017e03f1a3f4746ffecbbf9d7fec9c903325622d	2026-12-10 02:21:33.581823+00	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-07 02:21:33.581823+00
c9e82144-e0a2-4af0-83da-f261fa90b899	9c2027ce-8c44-4d79-ad2d-b33fb093bb84	e0eb7613d9c05e6cc627a3ec071d9137e24871ac6e3bb86adfaa739308119384	2026-12-10 16:45:12.392316+00	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-07 16:45:12.392316+00
3ebe5c83-e521-4af0-a802-d3fdfc1c5ab0	7006a65f-bea7-4381-b213-9f4dbeaa43b4	476161d6fb5216c80c05af0289b7395e93d35fbe5e125df60b7d321c017b2b46	2026-12-10 16:45:53.410644+00	\N	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-07 16:45:53.410644+00
358b23cd-e16a-4160-ba79-bb7555c5f399	f203d7a5-9161-4549-b43b-f296beab4ab2	cf888e50b6c1848abb72ecd11a31f63b7bcc5612912e3dfbf0cb12672c0c2990	2026-12-10 16:45:59.537268+00	2026-12-07 16:45:59.640711+00	92f998bd-0ab8-41a1-b5cd-13e96813da98	2026-12-07 16:45:59.537268+00
\.


--
-- TOC entry 3885 (class 0 OID 16608)
-- Dependencies: 228
-- Data for Name: listas_precios; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.listas_precios (id_lista_precio, id_lista_base, codigo, descripcion, valor_um, activo, fecha_creacion, fecha_actualizacion, clasificacion) FROM stdin;
7a15b9f0-0758-4769-8337-da70d93087bb	\N	BASE	Lista base	1.00	t	2026-12-04 00:29:00.531229+00	2026-12-07 03:30:52.567086+00	cliente
e077a85e-585a-4fdb-a08c-879b140ebecf	\N	PRVPUL3J	Proveedores prueba	\N	t	2026-12-07 03:33:58.799341+00	2026-12-07 03:33:58.799341+00	proveedor
0b4fe7e8-6c61-43fe-bdd0-922f4a7a70b4	7a15b9f0-0758-4769-8337-da70d93087bb	MAYPUL3J	Mayorista 2026	1.25	t	2026-12-07 03:33:58.955671+00	2026-12-07 03:33:59.184759+00	cliente
bc5f2e04-ccd2-4af4-8754-c0fe070c97fd	7a15b9f0-0758-4769-8337-da70d93087bb	IGUPUL3J	Igual a base	1.00	f	2026-12-07 03:33:59.016526+00	2026-12-07 03:33:59.345844+00	cliente
316ee443-20bb-4a10-a1bb-bf3cc978c64c	e077a85e-585a-4fdb-a08c-879b140ebecf	PRV484	Copiada desde el panel	1.00	t	2026-12-07 03:34:59.076924+00	2026-12-07 03:34:59.076924+00	proveedor
72fa1292-ddcd-445d-88cc-c24a7776a0fe	\N	PRVI57V6	Proveedores prueba	\N	t	2026-12-07 16:46:04.073756+00	2026-12-07 16:46:04.073756+00	proveedor
f7d77361-1ed5-4bab-9fa5-1b4407e18376	7a15b9f0-0758-4769-8337-da70d93087bb	MAYI57V6	Mayorista 2026	1.25	t	2026-12-07 16:46:04.150385+00	2026-12-07 16:46:04.252118+00	cliente
68dcd3a9-c411-4d1a-b866-abfca3764a9f	7a15b9f0-0758-4769-8337-da70d93087bb	IGUI57V6	Igual a base	1.00	f	2026-12-07 16:46:04.182167+00	2026-12-07 16:46:04.331986+00	cliente
\.


--
-- TOC entry 3878 (class 0 OID 16482)
-- Dependencies: 221
-- Data for Name: modulos; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.modulos (id_modulo, codigo, descripcion, orden, activo) FROM stdin;
68fb8638-7f9b-4b25-859a-e6dda767569e	usuarios	Usuarios y accesos	10	t
b5057418-bed3-4a96-b7ee-ef1a2952333d	partners	Clientes y proveedores	20	t
efa00f4c-bd90-4c00-9cfe-6618d0501cfc	tickets	Mesa de ayuda	30	t
f2bd63d6-c781-467e-8a56-e514b395a9ea	productos	Productos y servicios	40	t
ff9bf06c-9541-474b-9c25-e45db8f431a8	precios	Listas de precios	50	t
0b451cd7-3f5e-4d6a-ac55-1c82b14c3255	comprobantes	Comprobantes y facturacion	60	t
c6ebff1e-68f4-4241-b30d-1e987e50fff8	archivos	Archivos adjuntos	70	t
22c8c744-f1be-4c6c-8a45-46128186d232	explorador	Explorador de archivos	80	t
\.


--
-- TOC entry 3886 (class 0 OID 16634)
-- Dependencies: 229
-- Data for Name: partners; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.partners (id_partner, id_usuario_contacto, id_tipo_partner, id_lista_precio, codigo, razon_social, cuit, telefono, mail, condicion_iva, origen, activo, potencial, clasificacion, fecha_alta, fecha_baja, fecha_creacion, fecha_actualizacion) FROM stdin;
1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	\N	1ee37f30-b8b4-465a-b79d-9619010641e5	7a15b9f0-0758-4769-8337-da70d93087bb	ACMEP	ACME Prueba S.A.	30711234567	1145678900	contacto@acmeprueba.com	responsable inscripto	referido	t	f	cliente	2026-12-04 01:02:11.719931+00	\N	2026-12-04 01:02:11.719931+00	2026-12-07 16:46:47.811572+00
f8133164-9270-4e41-b201-aed194245c95	\N	e68e4877-e153-4de2-a269-21eeb8774284	7a15b9f0-0758-4769-8337-da70d93087bb	OTROP	OTRO Partner S.R.L.	27355566778	3514445566	admin@otropartner.com	monotributista	web	t	f	cliente	2026-12-04 01:02:11.726609+00	\N	2026-12-04 01:02:11.726609+00	2026-12-07 16:46:47.815837+00
\.


--
-- TOC entry 3879 (class 0 OID 16497)
-- Dependencies: 222
-- Data for Name: permisos; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.permisos (id_permiso, id_modulo, nombre) FROM stdin;
970a6ebe-511e-45d1-a4bf-4e1a515ac096	68fb8638-7f9b-4b25-859a-e6dda767569e	acceso
0b35b00c-cdf9-4188-8b2f-b80017d16b97	b5057418-bed3-4a96-b7ee-ef1a2952333d	acceso
ca36ffe3-5dac-4101-a936-68e57094dea5	efa00f4c-bd90-4c00-9cfe-6618d0501cfc	acceso
ea9d27c8-60c8-42a8-9862-40726a13057e	f2bd63d6-c781-467e-8a56-e514b395a9ea	acceso
8ec46a8c-f4b7-464a-b474-f3faed032579	ff9bf06c-9541-474b-9c25-e45db8f431a8	acceso
50a8ec56-8c33-4803-8958-a5a77d9db0d5	0b451cd7-3f5e-4d6a-ac55-1c82b14c3255	acceso
0a914dff-0da4-4c60-9752-c970552ceb49	c6ebff1e-68f4-4241-b30d-1e987e50fff8	acceso
69dcf906-efc7-48da-a078-7e45e34a9239	22c8c744-f1be-4c6c-8a45-46128186d232	acceso
\.


--
-- TOC entry 3895 (class 0 OID 16903)
-- Dependencies: 238
-- Data for Name: productos; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.productos (id_producto, codigo, descripcion, tipo, activo, fecha_creacion, fecha_actualizacion, venta, compra, inventario, id_unidad_medida) FROM stdin;
b0907fef-b6fc-4aa8-80f9-d232bf10d3da	TEST-MXCP4Q0S	otra	servicio	f	2026-12-07 03:13:52.086752+00	2026-12-07 03:13:52.897712+00	f	t	f	74951be0-95b6-42b3-a360-89c455435c07
883f8fdf-0beb-47db-a308-8bd38a690186	TMXCP5GFN-MOD	Producto de prueba	servicio	f	2026-12-07 03:14:26.31486+00	2026-12-07 03:14:26.815488+00	f	t	f	74951be0-95b6-42b3-a360-89c455435c07
6996683d-e857-4487-808b-b58223bd849f	TMXCP5GFN-UU	Usa la unidad	articulo	t	2026-12-07 03:14:26.988269+00	2026-12-07 03:14:27.072813+00	t	f	f	babfd751-9407-42b7-9746-08bba55f5543
3271065c-7222-4f05-825c-d8e70058a5ee	PANEL-3722	Producto creado desde el panel	articulo	t	2026-12-07 03:22:19.915989+00	2026-12-07 03:22:19.915989+00	t	t	f	babfd751-9407-42b7-9746-08bba55f5543
a94dfaf5-e9f7-4a89-a560-33f42f871e55	TMXDI4BLI-MOD	Producto de prueba	servicio	f	2026-12-07 16:45:22.240597+00	2026-12-07 16:45:22.516672+00	f	t	f	74951be0-95b6-42b3-a360-89c455435c07
6c245c54-c95e-4e4e-b8fe-c2ef2e813cea	TMXDI4BLI-UU	Usa la unidad	articulo	t	2026-12-07 16:45:22.622231+00	2026-12-07 16:45:22.655679+00	t	f	f	babfd751-9407-42b7-9746-08bba55f5543
f7edae92-13d2-42f4-a2ba-d891ba62164e	CRM-CHATBOT-IA	Crm con integracion chat bot con ia	servicio	t	2026-12-07 16:49:14.531495+00	2026-12-07 16:49:14.531495+00	t	f	f	a5ce059d-4dbf-45c5-924c-3626fd8a1283
\.


--
-- TOC entry 3896 (class 0 OID 16930)
-- Dependencies: 239
-- Data for Name: productos_listas_precios; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.productos_listas_precios (id_producto_lista_precio, id_producto, id_lista_precio, cantidad_um, precio, fecha_creacion, fecha_actualizacion, porcentaje_descuento, fecha_inicio_descuento, fecha_fin_descuento) FROM stdin;
\.


--
-- TOC entry 3880 (class 0 OID 16514)
-- Dependencies: 223
-- Data for Name: roles; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.roles (id_rol, nombre, descripcion, es_del_sistema, fecha_creacion, fecha_actualizacion) FROM stdin;
3708ded1-9df8-4d5d-831e-b09e3585c080	administrativo	Partners, productos, precios y comprobantes	t	2026-12-07 02:16:15.561637+00	2026-12-07 02:16:15.710285+00
ef7d70b0-a212-4fde-baa3-617fcce310b8	usuario_cliente	Usuario externo: solo sus propios tickets	t	2026-12-07 02:16:15.561637+00	2026-12-07 02:16:15.710285+00
4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	agente	Atiende tickets y gestiona su cartera de clientes	t	2026-12-07 02:16:15.561637+00	2026-12-07 16:45:53.301349+00
3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	administrador	Acceso total al sistema	t	2026-12-07 02:16:15.561637+00	2026-12-07 16:45:53.352068+00
\.


--
-- TOC entry 3881 (class 0 OID 16524)
-- Dependencies: 224
-- Data for Name: roles_permisos; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.roles_permisos (id_rol_permiso, id_rol, id_permiso, lectura, escritura) FROM stdin;
1ae47cc9-128e-4141-948d-1b35f91d2a05	3708ded1-9df8-4d5d-831e-b09e3585c080	0b35b00c-cdf9-4188-8b2f-b80017d16b97	t	t
b0771764-caae-45d8-a263-49f935ea5ae0	3708ded1-9df8-4d5d-831e-b09e3585c080	ca36ffe3-5dac-4101-a936-68e57094dea5	t	f
e59dfc10-988d-4d2d-8dd4-c710c32d55df	3708ded1-9df8-4d5d-831e-b09e3585c080	ea9d27c8-60c8-42a8-9862-40726a13057e	t	t
604c17e7-aeea-44a7-98ba-0ea4e6c415ac	3708ded1-9df8-4d5d-831e-b09e3585c080	8ec46a8c-f4b7-464a-b474-f3faed032579	t	t
7144d8c5-5feb-4264-88e4-8ea286df89cf	3708ded1-9df8-4d5d-831e-b09e3585c080	50a8ec56-8c33-4803-8958-a5a77d9db0d5	t	t
04a7acb0-26b5-459f-9447-031721778b90	3708ded1-9df8-4d5d-831e-b09e3585c080	0a914dff-0da4-4c60-9752-c970552ceb49	t	t
7e1d1a3d-757c-4f1b-972b-dce2c9a7ea2c	ef7d70b0-a212-4fde-baa3-617fcce310b8	ca36ffe3-5dac-4101-a936-68e57094dea5	t	t
3cd23647-24a8-4e05-8b75-8f9bd1b12f28	ef7d70b0-a212-4fde-baa3-617fcce310b8	0a914dff-0da4-4c60-9752-c970552ceb49	t	t
6a5a7b13-853a-4e69-95cd-b8b4fa3e7be6	3708ded1-9df8-4d5d-831e-b09e3585c080	69dcf906-efc7-48da-a078-7e45e34a9239	t	t
3f7ba9ae-aed6-4e95-9fba-3d83d0359e88	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	0b35b00c-cdf9-4188-8b2f-b80017d16b97	t	f
c20c8b38-60e6-42d7-b62b-791c9a8e1ac1	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	ca36ffe3-5dac-4101-a936-68e57094dea5	t	t
16973a30-5de5-4d07-a7bb-9bad0f1613fd	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	ea9d27c8-60c8-42a8-9862-40726a13057e	t	f
754bc4f0-b54b-4cac-ba67-53d358d3e0c2	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	8ec46a8c-f4b7-464a-b474-f3faed032579	t	f
49f15fbe-4726-4628-8fec-8a81f9e9e05c	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	0a914dff-0da4-4c60-9752-c970552ceb49	t	t
e51701cb-789f-4366-9f47-d4e58fbf863a	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	69dcf906-efc7-48da-a078-7e45e34a9239	t	f
b174e1cc-70ca-463e-b1f8-723cd959bc3c	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	970a6ebe-511e-45d1-a4bf-4e1a515ac096	t	t
dd3eaffe-e94e-4abd-9746-7fa852a27bee	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	0b35b00c-cdf9-4188-8b2f-b80017d16b97	t	t
6b209c6c-6b86-47d5-8c63-9a20f574b7de	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	ca36ffe3-5dac-4101-a936-68e57094dea5	t	t
118bf750-c664-4680-a5bb-e4123a39d4a9	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	ea9d27c8-60c8-42a8-9862-40726a13057e	t	t
6ec64bdb-7db1-4690-9acd-021e8d5aa4f4	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	8ec46a8c-f4b7-464a-b474-f3faed032579	t	t
353ec301-10b1-4e56-a35f-92575e83d6e4	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	50a8ec56-8c33-4803-8958-a5a77d9db0d5	t	t
a1080258-8a99-4c78-9a36-3be6eb50ae6a	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	0a914dff-0da4-4c60-9752-c970552ceb49	t	t
99f85388-8e7d-4c9a-ae9b-d51fa2ccf7e8	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	69dcf906-efc7-48da-a078-7e45e34a9239	t	t
\.


--
-- TOC entry 3891 (class 0 OID 16759)
-- Dependencies: 234
-- Data for Name: tickets; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.tickets (id_ticket, numero, id_agente, id_usuario_cliente, id_cliente, id_estado_ticket, titulo, descripcion, prioridad, fecha_creacion, fecha_actualizacion, fecha_cierre) FROM stdin;
a65904aa-ce66-4d63-ab37-d51802e9e08f	1	\N	\N	f8133164-9270-4e41-b201-aed194245c95	0d6e0749-f26b-42ab-b943-55be14cee657	Ticket de OTRO partner	No debe verlo el cliente de ACME	media	2026-12-04 01:02:11.727589+00	2026-12-04 01:02:11.727589+00	\N
41637b6e-5017-4426-85e8-376411b881f2	3	01c1b41f-1282-4d70-a4ed-291b95fc97ef	\N	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	84616823-a0c5-4b3b-9dcd-64295000bfe5	Alta desde selector	Creado por un agente usando el uuid de GET /partners	critica	2026-12-04 01:27:46.621854+00	2026-12-04 15:40:16.539479+00	2026-12-04 15:34:13.335038+00
3e9c1cb8-ca13-48e7-af37-3ae5a79a38fa	4	01c1b41f-1282-4d70-a4ed-291b95fc97ef	\N	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	f6470088-d0d9-4840-b9fa-6c978d026f07	test	test	alta	2026-12-04 15:40:51.399556+00	2026-12-04 15:59:53.191592+00	\N
c664b9d9-08cd-40fb-97a2-4efe646f2f38	2	01c1b41f-1282-4d70-a4ed-291b95fc97ef	053ae865-de01-4f2f-9759-4f8abe85e95b	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	f6470088-d0d9-4840-b9fa-6c978d026f07	No me entra el sistema	Error al iniciar sesion desde ayer	media	2026-12-04 01:02:43.590152+00	2026-12-04 16:00:55.468596+00	\N
5aa51e3e-e54b-4563-bbbb-1796b9c86548	5	\N	\N	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	0d6e0749-f26b-42ab-b943-55be14cee657	Ticket con adjuntos	Prueba de adjuntos	media	2026-12-07 02:52:41.094318+00	2026-12-07 02:52:41.094318+00	\N
ad196b14-93d8-4fd7-91ce-d0c223a84fdc	9	\N	\N	f8133164-9270-4e41-b201-aed194245c95	0d6e0749-f26b-42ab-b943-55be14cee657	Ticket de OTRO con adjunto	x	media	2026-12-07 02:52:41.356038+00	2026-12-07 02:52:41.356038+00	\N
42006719-ef84-4ad5-9e2d-13c151119001	10	\N	\N	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	0d6e0749-f26b-42ab-b943-55be14cee657	test	test	media	2026-12-07 02:53:57.270319+00	2026-12-07 02:53:57.270319+00	\N
f68638af-49ad-4002-a6fb-933ead1aa30b	11	\N	\N	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	0d6e0749-f26b-42ab-b943-55be14cee657	Ticket con adjuntos	Prueba de adjuntos	media	2026-12-07 16:44:51.819216+00	2026-12-07 16:44:51.819216+00	\N
f6269f97-37fd-49c1-946c-aaa1119b40cf	15	\N	\N	f8133164-9270-4e41-b201-aed194245c95	0d6e0749-f26b-42ab-b943-55be14cee657	Ticket de OTRO con adjunto	x	media	2026-12-07 16:44:52.028234+00	2026-12-07 16:44:52.028234+00	\N
\.


--
-- TOC entry 3884 (class 0 OID 16595)
-- Dependencies: 227
-- Data for Name: tipos_partners; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.tipos_partners (id_tipo_partner, codigo, descripcion, activo) FROM stdin;
1ee37f30-b8b4-465a-b79d-9619010641e5	empresa	Empresa	t
e68e4877-e153-4de2-a269-21eeb8774284	pyme	PyME	t
b924c177-20a6-41a9-92ea-f571b7a4a286	organismo	Organismo publico	t
c43560b7-544e-439d-ac5d-0fa452601ee8	particular	Particular	t
3cedc562-8ca0-4704-bb64-75edf8a2b91e	revendedor	Revendedor	t
c386f4f1-c3a8-483c-8bba-b274782b780d	proveedor_srv	Proveedor de servicios	t
\.


--
-- TOC entry 3900 (class 0 OID 25294)
-- Dependencies: 243
-- Data for Name: unidades_medida; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.unidades_medida (id_unidad_medida, codigo, descripcion, simbolo, orden, activo, es_del_sistema, fecha_creacion, fecha_actualizacion) FROM stdin;
babfd751-9407-42b7-9746-08bba55f5543	unidad	Unidad	u	10	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
a1e4e439-c4f2-45e4-a649-386adfee4deb	m3	Metro cubico	m3	100	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
f46859a6-e787-4e30-a737-57829c1e16a9	usuario	Usuario	us	150	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
48dcee4a-263d-45e2-93b4-29921f30ddf0	litro	Litro	l	70	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
cb91bdf9-8405-4408-82be-7c5910695802	g	Gramo	g	60	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
7f318963-8ca0-4f87-abb5-b4bda9db0365	caja	Caja	caja	120	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
ecafa0fb-0fba-432f-bd0e-71de83293dfa	km	Kilometro	km	110	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
0a04a312-4610-4b0e-8bd2-14a4e2934193	m2	Metro cuadrado	m2	90	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
3c5a7ef9-5fae-49c7-8cf4-fa3acb2b16c7	dia	Dia	d	30	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
a5ce059d-4dbf-45c5-924c-3626fd8a1283	hora	Hora	h	20	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
1b641138-cee0-4482-a86a-9e89c4fe4ff7	metro	Metro	m	80	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
2958c58d-f232-40c5-9d83-aa4299533619	licencia	Licencia	lic	140	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
403faf01-3fca-484d-a71c-645691c638af	mes	Mes	mes	40	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
553f8fee-a0c3-4534-abb8-6f48f75764e7	pack	Pack	pack	130	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 03:08:50.658341+00
74951be0-95b6-42b3-a360-89c455435c07	kg	Kilogramo	kg	50	t	t	2026-12-07 03:08:50.658341+00	2026-12-07 16:45:22.57681+00
\.


--
-- TOC entry 3877 (class 0 OID 16460)
-- Dependencies: 220
-- Data for Name: usuarios; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.usuarios (id_usuario, email, contrasena_hash, nombre, activo, fecha_creacion, fecha_actualizacion) FROM stdin;
f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	agente.prueba@basalto.com	$argon2id$v=19$m=19456,t=2,p=1$Ld3yeBsHLHIe4n1Zv6VYMg$91/4k8qNiY1XO5J/Pv3psb6r/14Qv9cZX0eV8WI0qCA	Agente Prueba	t	2026-12-04 01:02:11.707563+00	2026-12-04 01:02:11.707563+00
da59f7d4-23d7-41a3-8298-bf3c256f9289	cliente.prueba@acme.com	$argon2id$v=19$m=19456,t=2,p=1$Ld3yeBsHLHIe4n1Zv6VYMg$91/4k8qNiY1XO5J/Pv3psb6r/14Qv9cZX0eV8WI0qCA	Cliente Prueba	t	2026-12-04 01:02:11.718974+00	2026-12-04 01:02:11.718974+00
a9b4d5ec-c40a-42c8-8c65-5914e679544c	admin.prueba@basalto.com	$argon2id$v=19$m=19456,t=2,p=1$sM19BLAX/Sa+p18OhuMj5A$tZAaTLON+GkfFJMdJpA2pJK3dTgCB3oPE5PchPbWQ/M	Admin Prueba	t	2026-12-04 15:33:10.252058+00	2026-12-04 15:33:10.252058+00
92f998bd-0ab8-41a1-b5cd-13e96813da98	admin@somosbasalto.com	$argon2id$v=19$m=19456,t=2,p=1$sM19BLAX/Sa+p18OhuMj5A$tZAaTLON+GkfFJMdJpA2pJK3dTgCB3oPE5PchPbWQ/M	Administrador	t	2026-12-04 15:49:02.372204+00	2026-12-04 15:49:02.372204+00
a61f6070-795f-4fda-a010-fcd0fd802c1c	nuevo.mx9ijoe6@somosbasalto.com	$argon2id$v=19$m=19456,t=2,p=1$2Y3GYyCgYpeDwMJmm0pO8w$PKdp8IYrvxwW9CqtHr2zoKdw3DhMMATkIUZBrt1Nsjk	Usuario Renombrado	f	2026-12-04 21:46:14.246177+00	2026-12-04 21:46:14.556055+00
f2811228-980d-49e2-88f0-1176afee841a	nuevo.mx9ik1ap@somosbasalto.com	$argon2id$v=19$m=19456,t=2,p=1$SYHkm5rc4H62sX2vN7Q6zA$KC1gvWxYDnG0kh6ZlP6DOeQgfRI+TaQLAdolLNN+HKU	Usuario Renombrado	f	2026-12-04 21:46:30.941938+00	2026-12-04 21:46:31.111706+00
89d78914-4c85-4226-960d-12c2cb2cf568	canje.1407@somosbasalto.com	$argon2id$v=19$m=19456,t=2,p=1$M8tM7tbX/aRR/4BFfXHQkw$FMN6hHnrpxrjx/mqwufaxJcsFZysQEn9x6ilGPNAf/I	Prueba Canje	t	2026-12-04 21:56:53.501045+00	2026-12-04 21:57:34.858071+00
a7ddec71-aace-4bf9-a88d-d4efdd3195d4	tmp.mxcn9gce@somosbasalto.com	!sin-credencial	Temp Rol	f	2026-12-07 02:21:33.581823+00	2026-12-07 02:21:33.702885+00
9c2027ce-8c44-4d79-ad2d-b33fb093bb84	tmp.mxdi43zw@somosbasalto.com	!sin-credencial	Temp Rol	f	2026-12-07 16:45:12.392316+00	2026-12-07 16:45:12.472229+00
7006a65f-bea7-4381-b213-9f4dbeaa43b4	tmp.mxdi4zng@somosbasalto.com	!sin-credencial	Temp Rol	f	2026-12-07 16:45:53.410644+00	2026-12-07 16:45:53.48822+00
f203d7a5-9161-4549-b43b-f296beab4ab2	nuevo.mxdi545x@somosbasalto.com	$argon2id$v=19$m=19456,t=2,p=1$AWgVfxoPtPjip0yBy0uuOQ$rn2r0hTIvOFtpOiwThxC2h1LqDQFwrn79L84CNAF5tg	Usuario Renombrado	f	2026-12-07 16:45:59.537268+00	2026-12-07 16:45:59.739806+00
\.


--
-- TOC entry 3887 (class 0 OID 16682)
-- Dependencies: 230
-- Data for Name: usuarios_clientes; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.usuarios_clientes (id_usuario_cliente, id_cliente, id_usuario, activo, fecha_creacion) FROM stdin;
053ae865-de01-4f2f-9759-4f8abe85e95b	1b81ee00-7609-46ed-9a61-c5c0fcd66bf9	da59f7d4-23d7-41a3-8298-bf3c256f9289	t	2026-12-04 01:02:11.723666+00
\.


--
-- TOC entry 3882 (class 0 OID 16551)
-- Dependencies: 225
-- Data for Name: usuarios_roles; Type: TABLE DATA; Schema: basalto; Owner: basalto
--

COPY basalto.usuarios_roles (id_usuario_rol, id_usuario, id_rol, fecha_creacion) FROM stdin;
cab7a5c0-dd99-49c4-8c76-6732d157cf69	f2d496d5-a0f8-4cdb-ac3f-5e1f557e358f	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-04 01:02:11.715591+00
3c63f900-9947-4d57-885c-2c5b859c881d	da59f7d4-23d7-41a3-8298-bf3c256f9289	ef7d70b0-a212-4fde-baa3-617fcce310b8	2026-12-04 01:02:11.72556+00
689b1ebe-4a65-47dc-a26f-5a19ff1388cd	a9b4d5ec-c40a-42c8-8c65-5914e679544c	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	2026-12-04 15:33:24.096395+00
c192b7f8-ec12-4f8e-98cf-556580447d45	92f998bd-0ab8-41a1-b5cd-13e96813da98	3dbd32fe-c3a9-4072-a4ce-ed6a22edadc3	2026-12-04 15:49:02.376356+00
73c711f7-c25c-46a9-a7e0-6308de1a6e0c	a61f6070-795f-4fda-a010-fcd0fd802c1c	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-04 21:46:14.246177+00
ed608d76-c652-466c-aab9-2b6459978842	f2811228-980d-49e2-88f0-1176afee841a	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-04 21:46:30.941938+00
373a15c3-b9dd-4901-a344-a3f6fa746b54	89d78914-4c85-4226-960d-12c2cb2cf568	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-04 21:56:53.501045+00
b5d850eb-429c-4dc2-8968-b1add385cd50	a7ddec71-aace-4bf9-a88d-d4efdd3195d4	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-07 02:21:33.648727+00
3d465ee1-e286-486d-9853-defaa5b5d5c2	9c2027ce-8c44-4d79-ad2d-b33fb093bb84	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-07 16:45:12.437675+00
c92968fd-840b-43dc-9997-9192b38ed591	7006a65f-bea7-4381-b213-9f4dbeaa43b4	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-07 16:45:53.453332+00
017c0c7e-ebae-4d74-8303-5545aa444ef9	f203d7a5-9161-4549-b43b-f296beab4ab2	4b883550-07e6-4bd7-ac9f-0ddcb9b7ed13	2026-12-07 16:45:59.537268+00
\.


--
-- TOC entry 3930 (class 0 OID 0)
-- Dependencies: 233
-- Name: tickets_numero_seq; Type: SEQUENCE SET; Schema: basalto; Owner: basalto
--

SELECT pg_catalog.setval('basalto.tickets_numero_seq', 15, true);


--
-- TOC entry 3620 (class 2606 OID 16726)
-- Name: agentes_clientes agentes_clientes_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes_clientes
    ADD CONSTRAINT agentes_clientes_pkey PRIMARY KEY (id_agente_cliente);


--
-- TOC entry 3622 (class 2606 OID 16728)
-- Name: agentes_clientes agentes_clientes_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes_clientes
    ADD CONSTRAINT agentes_clientes_uq UNIQUE (id_agente, id_cliente);


--
-- TOC entry 3586 (class 2606 OID 16587)
-- Name: agentes agentes_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes
    ADD CONSTRAINT agentes_pkey PRIMARY KEY (id_agente);


--
-- TOC entry 3588 (class 2606 OID 16589)
-- Name: agentes agentes_usuario_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes
    ADD CONSTRAINT agentes_usuario_uq UNIQUE (id_usuario);


--
-- TOC entry 3647 (class 2606 OID 16882)
-- Name: archivos_detalle_tickets archivos_detalle_tickets_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos_detalle_tickets
    ADD CONSTRAINT archivos_detalle_tickets_pkey PRIMARY KEY (id_archivo_detalle_ticket);


--
-- TOC entry 3642 (class 2606 OID 16863)
-- Name: archivos archivos_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos
    ADD CONSTRAINT archivos_pkey PRIMARY KEY (id_archivo);


--
-- TOC entry 3645 (class 2606 OID 16865)
-- Name: archivos archivos_ruta_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos
    ADD CONSTRAINT archivos_ruta_key UNIQUE (ruta);


--
-- TOC entry 3668 (class 2606 OID 16991)
-- Name: comprobantes comprobantes_numeracion_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.comprobantes
    ADD CONSTRAINT comprobantes_numeracion_uq UNIQUE (tipo, letra, punto_venta, numero);


--
-- TOC entry 3671 (class 2606 OID 16989)
-- Name: comprobantes comprobantes_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.comprobantes
    ADD CONSTRAINT comprobantes_pkey PRIMARY KEY (id_comprobante);


--
-- TOC entry 3675 (class 2606 OID 17022)
-- Name: detalle_comprobantes detalle_comprobantes_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_comprobantes
    ADD CONSTRAINT detalle_comprobantes_pkey PRIMARY KEY (id_detalle_comprobante);


--
-- TOC entry 3639 (class 2606 OID 16830)
-- Name: detalle_tickets detalle_tickets_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_tickets
    ADD CONSTRAINT detalle_tickets_pkey PRIMARY KEY (id_detalle_ticket);


--
-- TOC entry 3624 (class 2606 OID 16757)
-- Name: estados_tickets estados_tickets_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.estados_tickets
    ADD CONSTRAINT estados_tickets_codigo_key UNIQUE (codigo);


--
-- TOC entry 3626 (class 2606 OID 16755)
-- Name: estados_tickets estados_tickets_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.estados_tickets
    ADD CONSTRAINT estados_tickets_pkey PRIMARY KEY (id_estado_ticket);


--
-- TOC entry 3679 (class 2606 OID 17072)
-- Name: invitaciones_usuario invitaciones_usuario_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.invitaciones_usuario
    ADD CONSTRAINT invitaciones_usuario_pkey PRIMARY KEY (id_invitacion);


--
-- TOC entry 3681 (class 2606 OID 17074)
-- Name: invitaciones_usuario invitaciones_usuario_token_hash_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.invitaciones_usuario
    ADD CONSTRAINT invitaciones_usuario_token_hash_key UNIQUE (token_hash);


--
-- TOC entry 3596 (class 2606 OID 16626)
-- Name: listas_precios listas_precios_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.listas_precios
    ADD CONSTRAINT listas_precios_codigo_key UNIQUE (codigo);


--
-- TOC entry 3598 (class 2606 OID 16624)
-- Name: listas_precios listas_precios_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.listas_precios
    ADD CONSTRAINT listas_precios_pkey PRIMARY KEY (id_lista_precio);


--
-- TOC entry 3560 (class 2606 OID 16496)
-- Name: modulos modulos_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.modulos
    ADD CONSTRAINT modulos_codigo_key UNIQUE (codigo);


--
-- TOC entry 3562 (class 2606 OID 16494)
-- Name: modulos modulos_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.modulos
    ADD CONSTRAINT modulos_pkey PRIMARY KEY (id_modulo);


--
-- TOC entry 3601 (class 2606 OID 16664)
-- Name: partners partners_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.partners
    ADD CONSTRAINT partners_codigo_key UNIQUE (codigo);


--
-- TOC entry 3606 (class 2606 OID 16662)
-- Name: partners partners_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.partners
    ADD CONSTRAINT partners_pkey PRIMARY KEY (id_partner);


--
-- TOC entry 3565 (class 2606 OID 16507)
-- Name: permisos permisos_modulo_nombre_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.permisos
    ADD CONSTRAINT permisos_modulo_nombre_uq UNIQUE (id_modulo, nombre);


--
-- TOC entry 3567 (class 2606 OID 16505)
-- Name: permisos permisos_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.permisos
    ADD CONSTRAINT permisos_pkey PRIMARY KEY (id_permiso);


--
-- TOC entry 3663 (class 2606 OID 16948)
-- Name: productos_listas_precios plp_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos_listas_precios
    ADD CONSTRAINT plp_uq UNIQUE (id_producto, id_lista_precio);


--
-- TOC entry 3654 (class 2606 OID 16926)
-- Name: productos productos_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos
    ADD CONSTRAINT productos_codigo_key UNIQUE (codigo);


--
-- TOC entry 3665 (class 2606 OID 16946)
-- Name: productos_listas_precios productos_listas_precios_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos_listas_precios
    ADD CONSTRAINT productos_listas_precios_pkey PRIMARY KEY (id_producto_lista_precio);


--
-- TOC entry 3657 (class 2606 OID 16924)
-- Name: productos productos_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos
    ADD CONSTRAINT productos_pkey PRIMARY KEY (id_producto);


--
-- TOC entry 3569 (class 2606 OID 16523)
-- Name: roles roles_nombre_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles
    ADD CONSTRAINT roles_nombre_key UNIQUE (nombre);


--
-- TOC entry 3575 (class 2606 OID 16536)
-- Name: roles_permisos roles_permisos_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles_permisos
    ADD CONSTRAINT roles_permisos_pkey PRIMARY KEY (id_rol_permiso);


--
-- TOC entry 3578 (class 2606 OID 16538)
-- Name: roles_permisos roles_permisos_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles_permisos
    ADD CONSTRAINT roles_permisos_uq UNIQUE (id_rol, id_permiso);


--
-- TOC entry 3572 (class 2606 OID 16521)
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id_rol);


--
-- TOC entry 3632 (class 2606 OID 16782)
-- Name: tickets tickets_numero_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_numero_uq UNIQUE (numero);


--
-- TOC entry 3634 (class 2606 OID 16780)
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id_ticket);


--
-- TOC entry 3590 (class 2606 OID 16607)
-- Name: tipos_partners tipos_partners_codigo_key; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tipos_partners
    ADD CONSTRAINT tipos_partners_codigo_key UNIQUE (codigo);


--
-- TOC entry 3592 (class 2606 OID 16605)
-- Name: tipos_partners tipos_partners_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tipos_partners
    ADD CONSTRAINT tipos_partners_pkey PRIMARY KEY (id_tipo_partner);


--
-- TOC entry 3685 (class 2606 OID 25316)
-- Name: unidades_medida unidades_medida_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.unidades_medida
    ADD CONSTRAINT unidades_medida_pkey PRIMARY KEY (id_unidad_medida);


--
-- TOC entry 3611 (class 2606 OID 16698)
-- Name: usuarios_clientes usuarios_clientes_cliente_par_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_clientes
    ADD CONSTRAINT usuarios_clientes_cliente_par_uq UNIQUE (id_usuario_cliente, id_cliente);


--
-- TOC entry 3613 (class 2606 OID 16694)
-- Name: usuarios_clientes usuarios_clientes_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_clientes
    ADD CONSTRAINT usuarios_clientes_pkey PRIMARY KEY (id_usuario_cliente);


--
-- TOC entry 3615 (class 2606 OID 16696)
-- Name: usuarios_clientes usuarios_clientes_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_clientes
    ADD CONSTRAINT usuarios_clientes_uq UNIQUE (id_cliente, id_usuario);


--
-- TOC entry 3558 (class 2606 OID 16479)
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id_usuario);


--
-- TOC entry 3580 (class 2606 OID 16561)
-- Name: usuarios_roles usuarios_roles_pkey; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_roles
    ADD CONSTRAINT usuarios_roles_pkey PRIMARY KEY (id_usuario_rol);


--
-- TOC entry 3583 (class 2606 OID 16563)
-- Name: usuarios_roles usuarios_roles_uq; Type: CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_roles
    ADD CONSTRAINT usuarios_roles_uq UNIQUE (id_usuario, id_rol);


--
-- TOC entry 3617 (class 1259 OID 16739)
-- Name: agentes_clientes_agente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX agentes_clientes_agente_idx ON basalto.agentes_clientes USING btree (id_agente);


--
-- TOC entry 3618 (class 1259 OID 16740)
-- Name: agentes_clientes_cliente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX agentes_clientes_cliente_idx ON basalto.agentes_clientes USING btree (id_cliente);


--
-- TOC entry 3648 (class 1259 OID 16900)
-- Name: archivos_dt_archivo_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX archivos_dt_archivo_idx ON basalto.archivos_detalle_tickets USING btree (id_archivo);


--
-- TOC entry 3649 (class 1259 OID 16901)
-- Name: archivos_dt_detalle_archivo_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX archivos_dt_detalle_archivo_uq ON basalto.archivos_detalle_tickets USING btree (id_detalle_ticket, id_archivo) WHERE (id_detalle_ticket IS NOT NULL);


--
-- TOC entry 3650 (class 1259 OID 16898)
-- Name: archivos_dt_detalle_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX archivos_dt_detalle_idx ON basalto.archivos_detalle_tickets USING btree (id_detalle_ticket);


--
-- TOC entry 3651 (class 1259 OID 16902)
-- Name: archivos_dt_ticket_archivo_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX archivos_dt_ticket_archivo_uq ON basalto.archivos_detalle_tickets USING btree (id_ticket, id_archivo) WHERE (id_ticket IS NOT NULL);


--
-- TOC entry 3652 (class 1259 OID 16899)
-- Name: archivos_dt_ticket_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX archivos_dt_ticket_idx ON basalto.archivos_detalle_tickets USING btree (id_ticket);


--
-- TOC entry 3643 (class 1259 OID 16871)
-- Name: archivos_propietario_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX archivos_propietario_idx ON basalto.archivos USING btree (id_propietario);


--
-- TOC entry 3666 (class 1259 OID 17003)
-- Name: comprobantes_archivo_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX comprobantes_archivo_idx ON basalto.comprobantes USING btree (id_archivo);


--
-- TOC entry 3669 (class 1259 OID 17002)
-- Name: comprobantes_partner_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX comprobantes_partner_idx ON basalto.comprobantes USING btree (id_partner, fecha_emision DESC);


--
-- TOC entry 3672 (class 1259 OID 17033)
-- Name: dc_comprobante_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX dc_comprobante_idx ON basalto.detalle_comprobantes USING btree (id_comprobante);


--
-- TOC entry 3673 (class 1259 OID 17034)
-- Name: dc_producto_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX dc_producto_idx ON basalto.detalle_comprobantes USING btree (id_producto);


--
-- TOC entry 3636 (class 1259 OID 16848)
-- Name: detalle_tickets_autor_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX detalle_tickets_autor_idx ON basalto.detalle_tickets USING btree (id_autor);


--
-- TOC entry 3637 (class 1259 OID 16847)
-- Name: detalle_tickets_citado_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX detalle_tickets_citado_idx ON basalto.detalle_tickets USING btree (id_citado);


--
-- TOC entry 3640 (class 1259 OID 16846)
-- Name: detalle_tickets_ticket_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX detalle_tickets_ticket_idx ON basalto.detalle_tickets USING btree (id_ticket, fecha_creacion);


--
-- TOC entry 3676 (class 1259 OID 17086)
-- Name: invitaciones_emisor_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX invitaciones_emisor_idx ON basalto.invitaciones_usuario USING btree (id_emisor);


--
-- TOC entry 3677 (class 1259 OID 17085)
-- Name: invitaciones_usuario_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX invitaciones_usuario_idx ON basalto.invitaciones_usuario USING btree (id_usuario);


--
-- TOC entry 3682 (class 1259 OID 17087)
-- Name: invitaciones_vigente_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX invitaciones_vigente_uq ON basalto.invitaciones_usuario USING btree (id_usuario) WHERE (fecha_uso IS NULL);


--
-- TOC entry 3593 (class 1259 OID 16632)
-- Name: listas_precios_base_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX listas_precios_base_idx ON basalto.listas_precios USING btree (id_lista_base);


--
-- TOC entry 3594 (class 1259 OID 25340)
-- Name: listas_precios_clasificacion_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX listas_precios_clasificacion_idx ON basalto.listas_precios USING btree (clasificacion) WHERE activo;


--
-- TOC entry 3599 (class 1259 OID 16679)
-- Name: partners_clasificacion_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX partners_clasificacion_idx ON basalto.partners USING btree (clasificacion) WHERE activo;


--
-- TOC entry 3602 (class 1259 OID 16678)
-- Name: partners_contacto_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX partners_contacto_idx ON basalto.partners USING btree (id_usuario_contacto, id_partner);


--
-- TOC entry 3603 (class 1259 OID 16675)
-- Name: partners_cuit_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX partners_cuit_uq ON basalto.partners USING btree (cuit) WHERE (cuit IS NOT NULL);


--
-- TOC entry 3604 (class 1259 OID 16677)
-- Name: partners_lista_precio_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX partners_lista_precio_idx ON basalto.partners USING btree (id_lista_precio);


--
-- TOC entry 3607 (class 1259 OID 16680)
-- Name: partners_razon_social_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX partners_razon_social_idx ON basalto.partners USING btree (lower(razon_social));


--
-- TOC entry 3608 (class 1259 OID 16676)
-- Name: partners_tipo_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX partners_tipo_idx ON basalto.partners USING btree (id_tipo_partner);


--
-- TOC entry 3563 (class 1259 OID 16513)
-- Name: permisos_modulo_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX permisos_modulo_idx ON basalto.permisos USING btree (id_modulo);


--
-- TOC entry 3660 (class 1259 OID 16960)
-- Name: plp_lista_precio_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX plp_lista_precio_idx ON basalto.productos_listas_precios USING btree (id_lista_precio);


--
-- TOC entry 3661 (class 1259 OID 16959)
-- Name: plp_producto_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX plp_producto_idx ON basalto.productos_listas_precios USING btree (id_producto);


--
-- TOC entry 3655 (class 1259 OID 16928)
-- Name: productos_descripcion_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX productos_descripcion_idx ON basalto.productos USING btree (lower(descripcion));


--
-- TOC entry 3658 (class 1259 OID 16927)
-- Name: productos_tipo_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX productos_tipo_idx ON basalto.productos USING btree (tipo) WHERE activo;


--
-- TOC entry 3659 (class 1259 OID 25326)
-- Name: productos_unidad_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX productos_unidad_idx ON basalto.productos USING btree (id_unidad_medida);


--
-- TOC entry 3570 (class 1259 OID 25257)
-- Name: roles_nombre_lower_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX roles_nombre_lower_uq ON basalto.roles USING btree (lower((nombre)::text));


--
-- TOC entry 3573 (class 1259 OID 16550)
-- Name: roles_permisos_permiso_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX roles_permisos_permiso_idx ON basalto.roles_permisos USING btree (id_permiso);


--
-- TOC entry 3576 (class 1259 OID 16549)
-- Name: roles_permisos_rol_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX roles_permisos_rol_idx ON basalto.roles_permisos USING btree (id_rol);


--
-- TOC entry 3627 (class 1259 OID 16807)
-- Name: tickets_abiertos_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX tickets_abiertos_idx ON basalto.tickets USING btree (id_agente, fecha_creacion DESC) WHERE (fecha_cierre IS NULL);


--
-- TOC entry 3628 (class 1259 OID 16804)
-- Name: tickets_agente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX tickets_agente_idx ON basalto.tickets USING btree (id_agente);


--
-- TOC entry 3629 (class 1259 OID 16803)
-- Name: tickets_cliente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX tickets_cliente_idx ON basalto.tickets USING btree (id_cliente);


--
-- TOC entry 3630 (class 1259 OID 16806)
-- Name: tickets_estado_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX tickets_estado_idx ON basalto.tickets USING btree (id_estado_ticket);


--
-- TOC entry 3635 (class 1259 OID 16805)
-- Name: tickets_usuario_cliente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX tickets_usuario_cliente_idx ON basalto.tickets USING btree (id_usuario_cliente, id_cliente);


--
-- TOC entry 3683 (class 1259 OID 25317)
-- Name: unidades_codigo_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX unidades_codigo_uq ON basalto.unidades_medida USING btree (lower((codigo)::text));


--
-- TOC entry 3609 (class 1259 OID 16709)
-- Name: usuarios_clientes_cliente_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX usuarios_clientes_cliente_idx ON basalto.usuarios_clientes USING btree (id_cliente);


--
-- TOC entry 3616 (class 1259 OID 16710)
-- Name: usuarios_clientes_usuario_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX usuarios_clientes_usuario_idx ON basalto.usuarios_clientes USING btree (id_usuario);


--
-- TOC entry 3556 (class 1259 OID 16480)
-- Name: usuarios_email_uq; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE UNIQUE INDEX usuarios_email_uq ON basalto.usuarios USING btree (lower(email));


--
-- TOC entry 3581 (class 1259 OID 16575)
-- Name: usuarios_roles_rol_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX usuarios_roles_rol_idx ON basalto.usuarios_roles USING btree (id_rol);


--
-- TOC entry 3584 (class 1259 OID 16574)
-- Name: usuarios_roles_usuario_idx; Type: INDEX; Schema: basalto; Owner: basalto
--

CREATE INDEX usuarios_roles_usuario_idx ON basalto.usuarios_roles USING btree (id_usuario);


--
-- TOC entry 3728 (class 2620 OID 17004)
-- Name: comprobantes comprobantes_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER comprobantes_set_fecha_actualizacion BEFORE UPDATE ON basalto.comprobantes FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3725 (class 2620 OID 16849)
-- Name: detalle_tickets detalle_tickets_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER detalle_tickets_set_fecha_actualizacion BEFORE UPDATE ON basalto.detalle_tickets FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3722 (class 2620 OID 16633)
-- Name: listas_precios listas_precios_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER listas_precios_set_fecha_actualizacion BEFORE UPDATE ON basalto.listas_precios FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3723 (class 2620 OID 16681)
-- Name: partners partners_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER partners_set_fecha_actualizacion BEFORE UPDATE ON basalto.partners FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3727 (class 2620 OID 16961)
-- Name: productos_listas_precios plp_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER plp_set_fecha_actualizacion BEFORE UPDATE ON basalto.productos_listas_precios FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3726 (class 2620 OID 16929)
-- Name: productos productos_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER productos_set_fecha_actualizacion BEFORE UPDATE ON basalto.productos FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3721 (class 2620 OID 25260)
-- Name: roles roles_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER roles_set_fecha_actualizacion BEFORE UPDATE ON basalto.roles FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3724 (class 2620 OID 16808)
-- Name: tickets tickets_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER tickets_set_fecha_actualizacion BEFORE UPDATE ON basalto.tickets FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3729 (class 2620 OID 25332)
-- Name: unidades_medida unidades_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER unidades_set_fecha_actualizacion BEFORE UPDATE ON basalto.unidades_medida FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3720 (class 2620 OID 16481)
-- Name: usuarios usuarios_set_fecha_actualizacion; Type: TRIGGER; Schema: basalto; Owner: basalto
--

CREATE TRIGGER usuarios_set_fecha_actualizacion BEFORE UPDATE ON basalto.usuarios FOR EACH ROW EXECUTE FUNCTION basalto.set_fecha_actualizacion();


--
-- TOC entry 3698 (class 2606 OID 16729)
-- Name: agentes_clientes agentes_clientes_agente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes_clientes
    ADD CONSTRAINT agentes_clientes_agente_fk FOREIGN KEY (id_agente) REFERENCES basalto.agentes(id_agente) ON DELETE CASCADE;


--
-- TOC entry 3699 (class 2606 OID 16734)
-- Name: agentes_clientes agentes_clientes_cliente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes_clientes
    ADD CONSTRAINT agentes_clientes_cliente_fk FOREIGN KEY (id_cliente) REFERENCES basalto.partners(id_partner) ON DELETE CASCADE;


--
-- TOC entry 3691 (class 2606 OID 16590)
-- Name: agentes agentes_usuario_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.agentes
    ADD CONSTRAINT agentes_usuario_fk FOREIGN KEY (id_usuario) REFERENCES basalto.usuarios(id_usuario) ON DELETE RESTRICT;


--
-- TOC entry 3708 (class 2606 OID 16893)
-- Name: archivos_detalle_tickets archivos_dt_archivo_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos_detalle_tickets
    ADD CONSTRAINT archivos_dt_archivo_fk FOREIGN KEY (id_archivo) REFERENCES basalto.archivos(id_archivo) ON DELETE RESTRICT;


--
-- TOC entry 3709 (class 2606 OID 16883)
-- Name: archivos_detalle_tickets archivos_dt_detalle_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos_detalle_tickets
    ADD CONSTRAINT archivos_dt_detalle_fk FOREIGN KEY (id_detalle_ticket) REFERENCES basalto.detalle_tickets(id_detalle_ticket) ON DELETE CASCADE;


--
-- TOC entry 3710 (class 2606 OID 16888)
-- Name: archivos_detalle_tickets archivos_dt_ticket_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos_detalle_tickets
    ADD CONSTRAINT archivos_dt_ticket_fk FOREIGN KEY (id_ticket) REFERENCES basalto.tickets(id_ticket) ON DELETE CASCADE;


--
-- TOC entry 3707 (class 2606 OID 16866)
-- Name: archivos archivos_propietario_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.archivos
    ADD CONSTRAINT archivos_propietario_fk FOREIGN KEY (id_propietario) REFERENCES basalto.usuarios(id_usuario) ON DELETE SET NULL;


--
-- TOC entry 3714 (class 2606 OID 16997)
-- Name: comprobantes comprobantes_archivo_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.comprobantes
    ADD CONSTRAINT comprobantes_archivo_fk FOREIGN KEY (id_archivo) REFERENCES basalto.archivos(id_archivo) ON DELETE SET NULL;


--
-- TOC entry 3715 (class 2606 OID 16992)
-- Name: comprobantes comprobantes_partner_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.comprobantes
    ADD CONSTRAINT comprobantes_partner_fk FOREIGN KEY (id_partner) REFERENCES basalto.partners(id_partner) ON DELETE RESTRICT;


--
-- TOC entry 3716 (class 2606 OID 17023)
-- Name: detalle_comprobantes dc_comprobante_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_comprobantes
    ADD CONSTRAINT dc_comprobante_fk FOREIGN KEY (id_comprobante) REFERENCES basalto.comprobantes(id_comprobante) ON DELETE CASCADE;


--
-- TOC entry 3717 (class 2606 OID 17028)
-- Name: detalle_comprobantes dc_producto_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_comprobantes
    ADD CONSTRAINT dc_producto_fk FOREIGN KEY (id_producto) REFERENCES basalto.productos(id_producto) ON DELETE RESTRICT;


--
-- TOC entry 3704 (class 2606 OID 16841)
-- Name: detalle_tickets detalle_tickets_autor_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_tickets
    ADD CONSTRAINT detalle_tickets_autor_fk FOREIGN KEY (id_autor) REFERENCES basalto.usuarios(id_usuario) ON DELETE RESTRICT;


--
-- TOC entry 3705 (class 2606 OID 16836)
-- Name: detalle_tickets detalle_tickets_citado_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_tickets
    ADD CONSTRAINT detalle_tickets_citado_fk FOREIGN KEY (id_citado) REFERENCES basalto.detalle_tickets(id_detalle_ticket) ON DELETE SET NULL;


--
-- TOC entry 3706 (class 2606 OID 16831)
-- Name: detalle_tickets detalle_tickets_ticket_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.detalle_tickets
    ADD CONSTRAINT detalle_tickets_ticket_fk FOREIGN KEY (id_ticket) REFERENCES basalto.tickets(id_ticket) ON DELETE CASCADE;


--
-- TOC entry 3718 (class 2606 OID 17080)
-- Name: invitaciones_usuario invitaciones_emisor_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.invitaciones_usuario
    ADD CONSTRAINT invitaciones_emisor_fk FOREIGN KEY (id_emisor) REFERENCES basalto.usuarios(id_usuario) ON DELETE SET NULL;


--
-- TOC entry 3719 (class 2606 OID 17075)
-- Name: invitaciones_usuario invitaciones_usuario_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.invitaciones_usuario
    ADD CONSTRAINT invitaciones_usuario_fk FOREIGN KEY (id_usuario) REFERENCES basalto.usuarios(id_usuario) ON DELETE CASCADE;


--
-- TOC entry 3692 (class 2606 OID 16627)
-- Name: listas_precios listas_precios_base_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.listas_precios
    ADD CONSTRAINT listas_precios_base_fk FOREIGN KEY (id_lista_base) REFERENCES basalto.listas_precios(id_lista_precio) ON DELETE RESTRICT;


--
-- TOC entry 3693 (class 2606 OID 16711)
-- Name: partners partners_contacto_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.partners
    ADD CONSTRAINT partners_contacto_fk FOREIGN KEY (id_usuario_contacto, id_partner) REFERENCES basalto.usuarios_clientes(id_usuario_cliente, id_cliente) ON DELETE SET NULL (id_usuario_contacto) DEFERRABLE INITIALLY DEFERRED;


--
-- TOC entry 3694 (class 2606 OID 16670)
-- Name: partners partners_lista_precio_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.partners
    ADD CONSTRAINT partners_lista_precio_fk FOREIGN KEY (id_lista_precio) REFERENCES basalto.listas_precios(id_lista_precio) ON DELETE RESTRICT;


--
-- TOC entry 3695 (class 2606 OID 16665)
-- Name: partners partners_tipo_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.partners
    ADD CONSTRAINT partners_tipo_fk FOREIGN KEY (id_tipo_partner) REFERENCES basalto.tipos_partners(id_tipo_partner) ON DELETE RESTRICT;


--
-- TOC entry 3686 (class 2606 OID 16508)
-- Name: permisos permisos_modulo_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.permisos
    ADD CONSTRAINT permisos_modulo_fk FOREIGN KEY (id_modulo) REFERENCES basalto.modulos(id_modulo) ON DELETE CASCADE;


--
-- TOC entry 3712 (class 2606 OID 16954)
-- Name: productos_listas_precios plp_lista_precio_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos_listas_precios
    ADD CONSTRAINT plp_lista_precio_fk FOREIGN KEY (id_lista_precio) REFERENCES basalto.listas_precios(id_lista_precio) ON DELETE CASCADE;


--
-- TOC entry 3713 (class 2606 OID 16949)
-- Name: productos_listas_precios plp_producto_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos_listas_precios
    ADD CONSTRAINT plp_producto_fk FOREIGN KEY (id_producto) REFERENCES basalto.productos(id_producto) ON DELETE CASCADE;


--
-- TOC entry 3711 (class 2606 OID 25321)
-- Name: productos productos_unidad_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.productos
    ADD CONSTRAINT productos_unidad_fk FOREIGN KEY (id_unidad_medida) REFERENCES basalto.unidades_medida(id_unidad_medida) ON DELETE RESTRICT;


--
-- TOC entry 3687 (class 2606 OID 16544)
-- Name: roles_permisos roles_permisos_permiso_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles_permisos
    ADD CONSTRAINT roles_permisos_permiso_fk FOREIGN KEY (id_permiso) REFERENCES basalto.permisos(id_permiso) ON DELETE CASCADE;


--
-- TOC entry 3688 (class 2606 OID 16539)
-- Name: roles_permisos roles_permisos_rol_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.roles_permisos
    ADD CONSTRAINT roles_permisos_rol_fk FOREIGN KEY (id_rol) REFERENCES basalto.roles(id_rol) ON DELETE CASCADE;


--
-- TOC entry 3700 (class 2606 OID 16788)
-- Name: tickets tickets_agente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_agente_fk FOREIGN KEY (id_agente) REFERENCES basalto.agentes(id_agente) ON DELETE SET NULL;


--
-- TOC entry 3701 (class 2606 OID 16783)
-- Name: tickets tickets_cliente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_cliente_fk FOREIGN KEY (id_cliente) REFERENCES basalto.partners(id_partner) ON DELETE RESTRICT;


--
-- TOC entry 3702 (class 2606 OID 16793)
-- Name: tickets tickets_estado_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_estado_fk FOREIGN KEY (id_estado_ticket) REFERENCES basalto.estados_tickets(id_estado_ticket) ON DELETE RESTRICT;


--
-- TOC entry 3703 (class 2606 OID 16798)
-- Name: tickets tickets_usuario_cliente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.tickets
    ADD CONSTRAINT tickets_usuario_cliente_fk FOREIGN KEY (id_usuario_cliente, id_cliente) REFERENCES basalto.usuarios_clientes(id_usuario_cliente, id_cliente) ON DELETE SET NULL (id_usuario_cliente);


--
-- TOC entry 3696 (class 2606 OID 16699)
-- Name: usuarios_clientes usuarios_clientes_cliente_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_clientes
    ADD CONSTRAINT usuarios_clientes_cliente_fk FOREIGN KEY (id_cliente) REFERENCES basalto.partners(id_partner) ON DELETE CASCADE;


--
-- TOC entry 3697 (class 2606 OID 16704)
-- Name: usuarios_clientes usuarios_clientes_usuario_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_clientes
    ADD CONSTRAINT usuarios_clientes_usuario_fk FOREIGN KEY (id_usuario) REFERENCES basalto.usuarios(id_usuario) ON DELETE CASCADE;


--
-- TOC entry 3689 (class 2606 OID 16569)
-- Name: usuarios_roles usuarios_roles_rol_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_roles
    ADD CONSTRAINT usuarios_roles_rol_fk FOREIGN KEY (id_rol) REFERENCES basalto.roles(id_rol) ON DELETE CASCADE;


--
-- TOC entry 3690 (class 2606 OID 16564)
-- Name: usuarios_roles usuarios_roles_usuario_fk; Type: FK CONSTRAINT; Schema: basalto; Owner: basalto
--

ALTER TABLE ONLY basalto.usuarios_roles
    ADD CONSTRAINT usuarios_roles_usuario_fk FOREIGN KEY (id_usuario) REFERENCES basalto.usuarios(id_usuario) ON DELETE CASCADE;


--
-- TOC entry 3906 (class 0 OID 0)
-- Dependencies: 6
-- Name: SCHEMA basalto; Type: ACL; Schema: -; Owner: basalto
--

GRANT USAGE ON SCHEMA basalto TO PUBLIC;


-- Completed on 2026-12-07 13:59:43

--
-- PostgreSQL database dump complete
--

\unrestrict f6i951jXx5HdZPjfzj6LBzfz2jFbvkwbUVlqSaomEKcZUYnbJH4mJS3pZEGhIYy

