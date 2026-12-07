# BASALTO · Controles ISO/IEC 27001:2022 en el código

## Antes que nada: qué parte del problema resuelve esto

ISO 27001 **no se certifica escribiendo buen código.** Lo que se audita es un
Sistema de Gestión de Seguridad de la Información (SGSI): alcance declarado,
análisis de riesgos, política, objetivos, asignación de responsabilidades,
capacitación, gestión de proveedores, revisión por la dirección, auditorías
internas y acciones correctivas. Eso es el grueso del trabajo y es documental
y organizativo, no técnico.

Los controles del **Anexo A** son los que el código puede sostener, y solo
algunos de ellos. Este documento mapea lo que está implementado en el backend
contra esos controles, para que cuando el auditor pida evidencia de "control
de acceso" o "registro de eventos" haya algo concreto que mostrar y un archivo
que abrir.

Dicho de otro modo: lo de abajo es necesario y no es suficiente.

---

## Controles implementados

### A.5.15 · Control de acceso · A.5.18 · Derechos de acceso

RBAC sobre el modelo del schema: `roles` → `roles_permisos` → `permisos` →
`modulos`, con banderas `lectura`/`escritura`.

- `backend/src/middlewares/authorize.ts` — decisión **deny by default**: sin
  permiso explícito no pasa.
- `backend/src/routes/*.routes.ts` — la cadena de controles de cada endpoint
  se lee en una sola pantalla: `authenticate → authorize → validate →
  controller`. Esto es a propósito: un auditor puede verificar la cobertura
  leyendo las rutas, sin recorrer la lógica.
- La identidad y los permisos **se recargan de la base en cada petición**
  (`usuariosRepository.cargarContexto`), no se leen del JWT. Revocar un rol o
  desactivar un usuario tiene efecto inmediato y no espera a que expire el
  token.

**Evidencia para auditoría:** los logs de `permiso.denegado` demuestran que el
control está activo y rechazando.

### A.8.3 · Restricción de acceso a la información

El filtro de alcance por cliente se aplica **dentro del SQL**, no en una capa
superior: `backend/src/repositories/tickets.repository.ts`.

Un usuario de cliente no puede leer datos de otro cliente ni cambiando el UUID
en la URL. Verificado: pedir el UUID de un ticket ajeno devuelve 404.

Es 404 y no 403 deliberadamente — un 403 confirmaría que ese UUID existe.

La razón de ponerlo en el repositorio y no en el servicio: si el filtro
viviera más arriba, cualquier consulta nueva que se olvide de aplicarlo abre
una fuga entre clientes. Abajo, hay que pasar por él.

### A.8.5 · Autenticación segura · A.5.17 · Información de autenticación

- **Argon2id** para las contraseñas (`backend/src/services/auth.service.ts`),
  con los parámetros de la hoja de OWASP (19 MiB, t=2, p=1).
- **Mensaje de error único** para email inexistente, contraseña incorrecta y
  usuario desactivado: no se puede enumerar cuentas.
- **Hash señuelo** cuando el email no existe, para que el tiempo de respuesta
  sea igual. Sin esto, la diferencia de latencia delata qué cuentas existen.
- **Algoritmo de JWT fijado** (`algorithms: ['HS256']`). Sin eso, un token con
  `alg: none` sería aceptado.
- **`typ` en el payload**: un refresh token no sirve para acceder a la API, ni
  un access token para refrescar. Verificado en ambas direcciones.
- Refresh token en cookie `HttpOnly` + `Secure` + `SameSite=Strict`, acotada a
  `path=/api/v1/auth` para que no viaje en el resto de la API; el access token
  nunca toca el disco del cliente.
- `POST /auth/refresh` canjea esa cookie por un access token nuevo y **rota el
  refresh token** en cada uso. Permite sesiones largas sin persistir nada en
  el cliente, que es lo que haría falta si el endpoint no existiera — y es
  exactamente lo que A.8.5 quiere evitar.
- El refresh recarga al usuario desde la base: una cookie viva de un usuario
  desactivado falla y se limpia.
- Política de contraseñas por longitud (12+), no por reglas de símbolos
  (`backend/src/schemas/auth.schema.ts`). Longitud antes que complejidad:
  resiste más y genera menos post-its.
- Límite de 128 caracteres en la contraseña: sin tope, un cuerpo de megabytes
  convierte el hasheo Argon2 en una denegación de servicio.

### A.8.15 · Registro de eventos · A.5.28 · Recolección de evidencia

- `backend/src/utils/audit.ts` — pista de auditoría explícita con quién, qué,
  cuándo, desde dónde y con qué resultado. Enum cerrado de acciones para que
  se puedan construir informes.
- Se audita: login exitoso y fallido, refresh de un usuario ya desactivado,
  logout, permiso denegado, creación y modificación de registros, exportación
  de datos.
- `requestId` de correlación en todas las capas y en el header
  `X-Request-Id` (`backend/src/middlewares/request-context.ts`). Sin un id que
  atraviese todo, un incidente no se puede reconstruir.
- Logs estructurados en JSON (`backend/src/utils/logger.ts`), consumibles por
  un SIEM sin transformaciones.

### A.8.12 · Prevención de fuga de datos

Lista de redacción en el logger: `authorization`, `cookie`, `set-cookie`,
`password`, `contrasena`, `contrasena_hash`, `token`, `secret`, `cuit`,
`privateKey`, `passphrase` y sus variantes anidadas.

En `backend/src/config/db.ts` se registra el texto del SQL que falló pero
**nunca los parámetros**: ahí viajan los datos personales.

Los 400 de validación devuelven el campo y el límite incumplido, pero **nunca
el valor recibido**: podría ser una credencial o un dato personal, y
terminaría en el log del cliente.

Es la fuga más común en aplicaciones web y la más fácil de evitar.

### A.8.24 · Uso de criptografía · A.8.20 · Seguridad de redes

- **Túnel SSH** hacia PostgreSQL (`backend/src/config/ssh-tunnel.ts`): la base
  no publica su puerto. Solo autenticación por clave privada, nunca contraseña.
- **Verificación de la huella del host** (`SSH_HOST_FINGERPRINT`). Sin esto el
  túnel es vulnerable a man-in-the-middle; es **obligatorio en producción** y
  el proceso no arranca sin él (validado en `env.ts`).
- El reenvío local escucha **solo en loopback**: no queda accesible desde la
  red.
- TLS hasta la base (`DB_SSL`) con `rejectUnauthorized: true` para cuando no
  hay túnel.
- HSTS, CSP, `X-Frame-Options` y demás vía Helmet (`backend/src/app.ts`).
- CORS con lista blanca explícita; en producción se rechaza `*` y cualquier
  origen `http://`.

### A.8.28 · Codificación segura

- **Consultas parametrizadas en todo el acceso a datos.** Cero concatenación
  de SQL.
- `search_path` fijado a `basalto,pg_catalog` en la conexión: deja fuera
  cualquier schema que un atacante pudiera crear para secuestrar nombres.
- Validación de toda entrada con Zod y esquemas `.strict()`: un campo no
  declarado es un error, no un dato que se cuela hacia un update masivo
  (mass assignment).
- TypeScript con `strict`, `noUncheckedIndexedAccess` y
  `exactOptionalPropertyTypes`.
- Las respuestas de error **nunca** llevan stack traces, SQL ni nombres de
  tabla (`backend/src/middlewares/error-handler.ts`). El detalle queda en el
  log del servidor.
- `/health` deliberadamente escueto: no revela versiones ni dependencias.

### A.8.6 · Gestión de capacidad

- Límite de tasa general y uno estricto para `/auth/login` (10 intentos /
  15 min por IP+email). Los logins exitosos no consumen cupo.
- Agrupación de IPv6 por /64: contar por IP exacta no limitaría nada a quien
  tiene un prefijo IPv6.
- Cuerpo de petición topado en 1 MB.
- `statement_timeout` y `query_timeout` de 30 s: corta consultas colgadas en
  lugar de agotar el pool.
- `porPagina` topado en 100.

### A.8.9 · Gestión de configuraciones · A.8.31 · Separación de entornos

- `backend/src/config/env.ts` valida toda la configuración al arranque y el
  proceso **no levanta** si falta algo o es inválido. Es preferible fallar en
  el arranque que servir peticiones que van a romper de a una.
- Endurecimiento específico de producción: sin `*` en CORS, sin `http://`,
  huella SSH obligatoria.
- Los errores de configuración listan **nombres** de variables, nunca valores.
- `.env` ignorado por git, `.env.example` versionado.

### A.5.29 / A.8.14 · Continuidad

Apagado ordenado en `backend/src/server.ts`: deja terminar las peticiones en
vuelo, cierra el pool y el túnel, con plazo máximo y salida forzada si algo
queda colgado. Evita dejar transacciones a medio camino.

---

## Lo que falta, y es importante

Nada de esto está hecho. Un auditor lo va a pedir.

### En el código

| Falta | Control | Nota |
|---|---|---|
| Lista de revocación de refresh tokens | A.8.5 | el refresh **rota** en cada canje, pero el token viejo sigue válido hasta expirar (7 días). La rotación acorta la ventana, no la cierra |
| Invalidar tokens al cambiar contraseña | A.8.5 | necesita `ALTER TABLE basalto.usuarios ADD COLUMN credencial_version integer NOT NULL DEFAULT 1;` y comparar en `authenticate` |
| Bloqueo de cuenta tras N fallos | A.8.5 | hoy solo hay rate limit por IP+email |
| MFA | A.8.5 | exigible al menos para roles privilegiados |
| Timeout de sesión por inactividad | A.5.15 | `SESSION_IDLE_TIMEOUT_MIN` está en el env pero **no se aplica todavía** |
| Historial de cambios de estado de tickets | A.8.15 | tabla de auditoría en la base |
| Rate limit con store compartido | A.8.6 | el actual es en memoria: con más de una instancia el límite no es real |
| **Analisis antivirus de los adjuntos** | **A.8.7** | **no existe.** El tipo se valida por contenido y la descarga va como attachment + nosniff, pero nada analiza el archivo. Que el panel no lo ejecute no alcanza: el adjunto se descarga a la maquina de alguien |
| Tests de seguridad automatizados | A.8.29 | los controles se verificaron a mano |
| Separación `archivos` / `explorador` | A.5.15 | **resuelto.** Eran un solo permiso, y `usuario_cliente` lo tenía con lectura y escritura: un listado sin alcance le habría mostrado los documentos de todos los demás clientes. Se partió en dos módulos (migración 005) para poder cerrar el explorador sin romperle la descarga de los adjuntos de sus propios tickets, y el alcance se aplica igual dentro del SQL |
| SAST + análisis de dependencias en CI | A.8.8 | `npm audit` existe como script, no hay CI |

### Fuera del código

- **Logs append-only con retención definida.** Hoy los eventos de auditoría
  van al log estructurado; para certificar, el destino tiene que ser
  inmutable, con retención declarada y acceso restringido. Un log que el
  atacante puede borrar no es evidencia.
- **Gestor de secretos.** `.env` en el servidor no es una respuesta aceptable
  para producción.
- **Copias de respaldo y prueba de restauración** (A.8.13). El respaldo que
  nunca se restauró no existe.
- **Sincronización de relojes** (A.8.17) en todos los servidores.
- **Cifrado en reposo** de la base y de los archivos adjuntos.
- **Gestión de accesos privilegiados** (A.8.2): quién tiene el bastión, con
  qué claves, revisadas cada cuánto.
- **Revisión periódica de permisos** (A.5.18): el modelo RBAC permite
  revisarlos; hace falta el procedimiento que diga cada cuánto y quién firma.
- **Procedimiento de respuesta a incidentes** (A.5.24–A.5.28).
- **Clasificación de la información** (A.5.12): qué datos del sistema son
  personales y qué trato requieren.
- **Control de versiones de la documentación** (A.5.33, protección de
  registros). Ver la nota al final: este archivo ya se perdió una vez por no
  estar commiteado.

---

## Cómo se verificó lo implementado

Pruebas de extremo a extremo contra el contenedor PostgreSQL real
(2026-12-03). Resultado: 25 de 25.

### Autenticación y autorización

| # | Prueba | Esperado | Resultado |
|---|---|---|---|
| 1 | Login con contraseña incorrecta | 401 | 401 |
| 2 | Login con email inexistente | 401, mensaje idéntico | 401, idéntico |
| 3 | Campo no declarado en el body | 400 | 400 |
| 4 | `/tickets` sin token | 401 | 401 |
| 5 | Login válido de agente | 200 + token | 200 |
| 6 | Permisos efectivos del agente | según roles | `tickets:rw, archivos:rw, explorador:r, partners:r, precios:r, productos:r` |
| 7 | Login de usuario de cliente | 200, `esAgente:false` | 200 |

### Aislamiento entre clientes (A.8.3)

| # | Prueba | Esperado | Resultado |
|---|---|---|---|
| 8 | Agente ve tickets de todos los clientes | sí | sí |
| 9 | Cliente no ve tickets ajenos | 0 resultados | 0 |
| 10 | Cliente crea ticket | hereda su partner | sí |
| 11 | Cliente ve solo el propio | 1 resultado | 1 |
| 12 | **IDOR**: cliente pide UUID ajeno | 404 | 404 |
| 13 | Agente pide el mismo UUID | 200 | 200 |
| 14 | UUID malformado | 400 | 400 |

Las pruebas 9 a 13 son las que demuestran A.8.3. Son las que conviene
convertir en tests automatizados primero, porque son las que protegen el
aislamiento entre clientes.

### Sesión (A.8.5)

| # | Prueba | Esperado | Resultado |
|---|---|---|---|
| 15 | Login deja la cookie de refresh | `Set-Cookie` | sí |
| 16 | `/auth/refresh` solo con la cookie | 200 + token + usuario | 200 |
| 17 | `/auth/refresh` sin cookie | 401 | 401 |
| 18 | Access token puesto en la cookie de refresh | 401 (`typ` inválido) | 401 |

### Validación de entrada (A.8.28)

Cada caso devolvió el código estable esperado:

| # | Caso | `codigo` |
|---|---|---|
| 19 | título de 2 caracteres | `min_longitud` + `minimo: 3` |
| 20 | campo obligatorio ausente | `requerido` |
| 21 | prioridad fuera del enum | `valor_no_permitido` + `opciones` |
| 22 | campo no declarado | `campo_no_permitido` |
| 23 | UUID inválido en params | `uuid_invalido` |
| 24 | `porPagina=5000` | `max_valor` + `maximo: 100` |
| 25 | título numérico | `tipo_invalido` |

---

## Nota sobre este archivo

Este documento se creó el 2026-12-03 y **se borró del disco sin haber sido
commiteado**, junto con `db/preliminar-schema.sql`. Hubo que reescribirlo.

No se identificó la causa. Mientras no se sepa, conviene commitear la
documentación de seguridad en cuanto se escribe: para ISO 27001 esto no es
solo prudencia operativa, es el control **A.5.33 (protección de registros)**.
Un SGSI cuya documentación puede desaparecer sin rastro no pasa una auditoría.
