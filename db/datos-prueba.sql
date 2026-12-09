-- =====================================================================
-- BASALTO · Datos de prueba (SOLO DESARROLLO LOCAL)
--
-- Requiere: db/schema.sql y db/seed.sql aplicados.
-- Idempotente: se puede correr varias veces.
--
-- NO se ejecuta automaticamente en docker-compose, a proposito. Si estuviera
-- en la cadena de inicializacion, cualquiera que copie ese compose para otro
-- entorno se llevaria usuarios con una contrasena publicada. Eso es
-- credenciales por defecto en un entorno real: ISO 27001 A.5.17 y A.8.31
-- (separacion de entornos).
--
-- Aplicar a mano:
--   docker compose cp db/datos-prueba.sql db:/tmp/dp.sql
--   docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/dp.sql
--
-- La contrasena de los tres usuarios es: ClaveDePrueba123
-- El hash de abajo es argon2id de esa clave. Esta versionado porque es un
-- dato de prueba de una clave ya publica, no un secreto.
-- =====================================================================

-- client_encoding explicito: psql toma el del entorno del contenedor y, si
-- ahi la locale no es UTF-8, interpreta este archivo UTF-8 como LATIN1 y
-- guarda los acentos doble-codificados. Puesto aca viaja con el archivo y no
-- depende de como lo invoquen.
SET client_encoding = 'UTF8';

SET search_path TO basalto, public;

\set hash_prueba '$argon2id$v=19$m=19456,t=2,p=1$sM19BLAX/Sa+p18OhuMj5A$tZAaTLON+GkfFJMdJpA2pJK3dTgCB3oPE5PchPbWQ/M'

-- ---------------------------------------------------------------------
-- Partners de prueba
-- ---------------------------------------------------------------------
INSERT INTO partners (id_tipo_partner, id_lista_precio, codigo, razon_social, clasificacion)
SELECT t.id_tipo_partner, l.id_lista_precio, 'ACMEP', 'ACME Prueba S.A.', 'cliente'
  FROM tipos_partners t, listas_precios l
 WHERE t.codigo = 'empresa' AND l.codigo = 'BASE'
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO partners (id_tipo_partner, id_lista_precio, codigo, razon_social, clasificacion)
SELECT t.id_tipo_partner, l.id_lista_precio, 'OTROP', 'OTRO Partner S.R.L.', 'cliente'
  FROM tipos_partners t, listas_precios l
 WHERE t.codigo = 'pyme' AND l.codigo = 'BASE'
ON CONFLICT (codigo) DO NOTHING;

-- Datos de contacto, para que la pantalla de detalle tenga algo que mostrar.
-- Se actualizan siempre (no es ON CONFLICT DO NOTHING) para que una base
-- creada antes de este agregado tambien los reciba.
UPDATE partners SET
    cuit          = '30711234567',
    telefono      = '1145678900',
    mail          = 'contacto@acmeprueba.com',
    condicion_iva = 'responsable inscripto',
    origen        = 'referido'
 WHERE codigo = 'ACMEP';

UPDATE partners SET
    cuit          = '27355566778',
    telefono      = '3514445566',
    mail          = 'admin@otropartner.com',
    condicion_iva = 'monotributista',
    origen        = 'web'
 WHERE codigo = 'OTROP';

-- ---------------------------------------------------------------------
-- Usuarios
-- ---------------------------------------------------------------------
-- ATENCION sobre admin@somosbasalto.com: es el dominio real de la empresa,
-- no un dominio de prueba. La contrasena de abajo esta publicada en este
-- archivo, asi que esta cuenta SOLO sirve para el entorno local. Antes de
-- usarla en cualquier entorno compartido hay que cambiarle la clave.
INSERT INTO usuarios (email, contrasena_hash, nombre) VALUES
  ('admin@somosbasalto.com',     :'hash_prueba', 'Administrador'),
  ('admin.prueba@basalto.com',   :'hash_prueba', 'Admin Prueba'),
  ('agente.prueba@basalto.com',  :'hash_prueba', 'Agente Prueba'),
  ('cliente.prueba@acme.com',    :'hash_prueba', 'Cliente Prueba')
ON CONFLICT DO NOTHING;

-- Roles
INSERT INTO usuarios_roles (id_usuario, id_rol)
SELECT u.id_usuario, r.id_rol
  FROM (VALUES
          ('admin@somosbasalto.com',    'administrador'),
          ('admin.prueba@basalto.com',  'administrador'),
          ('agente.prueba@basalto.com', 'agente'),
          ('cliente.prueba@acme.com',   'usuario_cliente')
       ) AS v(email, rol)
  JOIN usuarios u ON lower(u.email) = lower(v.email)
  JOIN roles r    ON r.nombre = v.rol
ON CONFLICT (id_usuario, id_rol) DO NOTHING;

-- El admin tambien es agente interno: si no, no puede gestionar tickets
-- (prioridad y asignacion exigen ser agente, no solo tener el permiso).
INSERT INTO agentes (id_usuario)
SELECT id_usuario FROM usuarios
 WHERE lower(email) IN ('admin@somosbasalto.com',
                        'admin.prueba@basalto.com',
                        'agente.prueba@basalto.com')
ON CONFLICT (id_usuario) DO NOTHING;

-- El usuario de cliente queda habilitado sobre ACMEP, y solo sobre ese.
INSERT INTO usuarios_clientes (id_cliente, id_usuario)
SELECT p.id_partner, u.id_usuario
  FROM partners p, usuarios u
 WHERE p.codigo = 'ACMEP' AND lower(u.email) = 'cliente.prueba@acme.com'
ON CONFLICT (id_cliente, id_usuario) DO NOTHING;

-- ---------------------------------------------------------------------
-- Un ticket de OTRO partner, para poder verificar el aislamiento: el
-- usuario de ACMEP no deberia poder verlo ni por UUID.
-- ---------------------------------------------------------------------
INSERT INTO tickets (id_cliente, id_estado_ticket, titulo, descripcion)
SELECT p.id_partner, e.id_estado_ticket,
       'Ticket de OTRO partner', 'No debe verlo el usuario de ACME'
  FROM partners p, estados_tickets e
 WHERE p.codigo = 'OTROP' AND e.codigo = 'nuevo'
   AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.titulo = 'Ticket de OTRO partner');

-- ---------------------------------------------------------------------
-- Un ticket de ACMEP con hilo, para que el panel tenga algo real que
-- mostrar: un mensaje publico del agente, una NOTA INTERNA y una respuesta
-- del cliente. La nota interna es el caso importante: sirve para verificar
-- que el usuario de cliente recibe 2 entradas y el agente 3.
-- ---------------------------------------------------------------------
INSERT INTO tickets (id_cliente, id_estado_ticket, id_usuario_cliente,
                     titulo, descripcion, prioridad)
SELECT p.id_partner,
       e.id_estado_ticket,
       uc.id_usuario_cliente,
       'No me entra el sistema',
       'Desde ayer no puedo iniciar sesion. Me dice que las credenciales son invalidas.',
       'alta'
  FROM partners p
  JOIN estados_tickets e  ON e.codigo = 'en_progreso'
  JOIN usuarios_clientes uc ON uc.id_cliente = p.id_partner
  JOIN usuarios u         ON u.id_usuario = uc.id_usuario
 WHERE p.codigo = 'ACMEP'
   AND lower(u.email) = 'cliente.prueba@acme.com'
   AND NOT EXISTS (
         SELECT 1 FROM tickets t WHERE t.titulo = 'No me entra el sistema'
       );

-- Entradas del hilo. `visibilidad` false = nota interna.
-- Los desplazamientos de fecha_creacion mantienen el orden de la conversacion
-- sin depender del orden de insercion.
INSERT INTO detalle_tickets (id_ticket, id_autor, descripcion, visibilidad,
                             tipo_detalle, fecha_creacion)
SELECT t.id_ticket, a.id_usuario, v.texto, v.publico,
       v.tipo::tipo_detalle_ticket, t.fecha_creacion + v.desplazamiento
  FROM tickets t
  JOIN (VALUES
          ('agente.prueba@basalto.com',
           'Ya revisamos el acceso, probá de nuevo.',
           true,  'mensaje',    interval '10 minutes'),
          ('agente.prueba@basalto.com',
           'Nota interna: el cliente tiene la licencia vencida. No se lo comuniques todavía, primero lo valida comercial.',
           false, 'comentario', interval '12 minutes'),
          ('cliente.prueba@acme.com',
           'Sigue sin funcionar, me da el mismo error.',
           true,  'mensaje',    interval '25 minutes')
       ) AS v(email, texto, publico, tipo, desplazamiento) ON true
  JOIN usuarios a ON lower(a.email) = lower(v.email)
 WHERE t.titulo = 'No me entra el sistema'
   AND NOT EXISTS (
         SELECT 1 FROM detalle_tickets d
          WHERE d.id_ticket = t.id_ticket AND d.descripcion = v.texto
       );

-- ---------------------------------------------------------------------
-- Un comprobante con su PDF y sus renglones
-- ---------------------------------------------------------------------
--
-- Sirve para dos cosas: que `GET /archivos/arbol` tenga algo que poner en
-- `<cliente>/comprobantes/<tipo>` —la forma de arbol que pidio el usuario— y
-- que el modulo de comprobantes tenga un comprobante con detalle para abrir
-- en desarrollo.
--
-- Los renglones NO son decorativos: la cabecera guarda `total_sin_iva` y
-- `total_iva`, y el panel compara esos dos valores contra la suma de los
-- renglones y avisa en pantalla cuando no cierran. Una cabecera de 1000 + 210
-- con la tabla de renglones vacia es justo el caso que dispara ese aviso, asi
-- que lo primero que veia cualquiera que abriera el modulo en desarrollo era
-- una factura que se contradice. Los dos renglones de abajo suman exactamente
-- 1000.00 de neto y 210.00 de IVA.
--
-- OJO, la limitacion: esto crea la FILA, no el archivo en disco. Hasta que
-- alguien ponga los bytes, `GET /archivos/<id>` de este archivo va a dar
-- 404 (el stream no encuentra la ruta). Para ponerlos en el contenedor:
--
--   docker compose exec -T -u node api sh -c \
--     'mkdir -p /var/lib/basalto/archivos/clientes/ACMEP_prueba/comprobantes && \
--      printf "%PDF-1.4 fixture\n" > \
--        /var/lib/basalto/archivos/clientes/ACMEP_prueba/comprobantes/factura-test.pdf'
--
-- `tamano_bytes` tiene que coincidir con el tamano real del archivo: la
-- descarga manda `Content-Length` desde la base, asi que si miente el cliente
-- se queda esperando bytes que no llegan.
INSERT INTO archivos (id_archivo, nombre, ruta, mime_type, tamano_bytes, id_propietario)
SELECT '11111111-1111-4111-8111-111111111111',
       'factura-test.pdf',
       'clientes/ACMEP_prueba/comprobantes/factura-test.pdf',
       'application/pdf',
       17,
       u.id_usuario
  FROM usuarios u
 WHERE lower(u.email) = 'admin@somosbasalto.com'
ON CONFLICT (id_archivo) DO NOTHING;

INSERT INTO comprobantes (id_comprobante, id_partner, id_archivo, tipo, letra,
                          punto_venta, numero, total_sin_iva, total_iva)
SELECT '22222222-2222-4222-8222-222222222222',
       p.id_partner,
       '11111111-1111-4111-8111-111111111111',
       'FC', 'A', '00001', '00000042', 1000.00, 210.00
  FROM partners p
 WHERE p.codigo = 'ACMEP'
ON CONFLICT (id_comprobante) DO NOTHING;

-- Dos productos de venta para los renglones. No habia ninguno sembrado: los
-- que hay en una base de desarrollo son los que fue dejando cada prueba, con
-- codigos generados, asi que un renglon no se podia escribir contra un
-- producto estable. Estos dos tienen codigo fijo y se buscan por codigo, no
-- por uuid.
INSERT INTO productos (codigo, descripcion, tipo, id_unidad_medida, venta, compra, inventario)
SELECT v.codigo, v.descripcion, v.tipo::tipo_producto, um.id_unidad_medida, true, false, false
  FROM (VALUES
          ('SRV-SOP',   'Hora de soporte',      'servicio', 'hora'),
          ('LIC-PANEL', 'Licencia del panel',   'servicio', 'licencia')
       ) AS v(codigo, descripcion, tipo, unidad)
  JOIN unidades_medida um ON um.codigo = v.unidad
ON CONFLICT (codigo) DO NOTHING;

-- Los renglones. `importe_lista` es el importe del renglon ENTERO antes del
-- descuento de linea, no el unitario: 4 horas a 150 son 600.00, y 2 licencias
-- a 200 son 400.00. El unitario lo deriva el panel dividiendo por `cantidad`.
--
-- Van sin descuento (`porcentaje_dto` queda en su default 0), asi que el neto
-- coincide con el bruto y la cabecera de 1000 + 210 cierra. Para probar el
-- descuento conviene cargar un comprobante nuevo desde el alta, no torcer
-- este, que es el que sostiene la rama del explorador.
--
-- Ni `neto` ni `total_iva` se escriben: son columnas generadas (migracion
-- 006). Al 21 % el IVA da 126.00 y 84.00, que suman los 210.00 de la
-- cabecera.
--
-- `detalle_comprobantes` no tiene clave natural, asi que la idempotencia va
-- con NOT EXISTS sobre (comprobante, producto) y no con ON CONFLICT.
INSERT INTO detalle_comprobantes (id_comprobante, id_producto, cantidad,
                                  importe_lista, porcentaje_iva)
SELECT '22222222-2222-4222-8222-222222222222',
       pr.id_producto, v.cantidad, v.importe_lista, 21.00
  FROM (VALUES
          ('SRV-SOP',   4.0000, 600.00),
          ('LIC-PANEL', 2.0000, 400.00)
       ) AS v(codigo, cantidad, importe_lista)
  JOIN productos pr ON pr.codigo = v.codigo
 WHERE EXISTS (
         SELECT 1 FROM comprobantes c
          WHERE c.id_comprobante = '22222222-2222-4222-8222-222222222222'
       )
   AND NOT EXISTS (
         SELECT 1 FROM detalle_comprobantes dc
          WHERE dc.id_comprobante = '22222222-2222-4222-8222-222222222222'
            AND dc.id_producto = pr.id_producto
       );


-- ---------------------------------------------------------------------
SELECT u.email,
       u.activo,
       (a.id_agente IS NOT NULL) AS es_agente,
       string_agg(r.nombre, ', ') AS roles
  FROM usuarios u
  LEFT JOIN agentes a         ON a.id_usuario = u.id_usuario
  LEFT JOIN usuarios_roles ur ON ur.id_usuario = u.id_usuario
  LEFT JOIN roles r           ON r.id_rol = ur.id_rol
 GROUP BY u.email, u.activo, a.id_agente
 ORDER BY u.email;
