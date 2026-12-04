# BASALTO · Contrato de la API (v1)

Fuente de verdad para el frontend. Si algo de acá cambia, se actualiza este
archivo en el mismo commit que el código.

- **Base URL (desarrollo):** `http://localhost:4000/api/v1`
- **Backend:** `C:\BSG\BSG-backend\backend` — arrancar con `npm run dev`
- **Base de datos:** contenedor `bsg-postgres` en `127.0.0.1:5433`
  (`docker compose up -d` en `C:\BSG\BSG-backend`)

Verificado de punta a punta el 2026-12-03 contra el contenedor real: los
códigos de estado y las formas de respuesta de abajo son los observados, no
los pretendidos.

---

## Autenticación

El **access token** va en memoria del cliente (nunca en `localStorage`: un XSS
lo leería). El **refresh token** lo pone el backend en una cookie `HttpOnly`,
`SameSite=Strict`, `path=/api/v1/auth`, invisible para JavaScript.

Todas las rutas salvo `/health`, `/auth/login` y `/auth/refresh` exigen:

```
Authorization: Bearer <accessToken>
```

Vigencia del access token: **15 minutos**.

### Arranque de la aplicación

```
POST /auth/refresh   →  200: hay sesión, usá el accessToken que devuelve
                     →  401: no hay sesión, al login
```

La cookie viaja sola (con `credentials: 'include'`). **No hace falta
`GET /auth/yo` después del refresh**: la respuesta ya trae el objeto
`usuario`. Lo mismo al recibir un 401 en cualquier llamada: un `refresh` y se
reintenta una vez; si el refresh también da 401, al login.

### `POST /auth/login`

```jsonc
// request
{ "email": "agente.prueba@basalto.com", "contrasena": "ClaveDePrueba123" }
```

```jsonc
// 200
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "usuario": {
    "idUsuario": "uuid",
    "email": "agente.prueba@basalto.com",
    "nombre": "Agente Prueba",
    "roles": ["agente"],
    "permisos": [
      { "modulo": "tickets",  "lectura": true, "escritura": true },
      { "modulo": "partners", "lectura": true, "escritura": false }
    ],
    "esAgente": true
  }
}
```

- **401** credenciales inválidas. El mensaje es **idéntico** para email
  inexistente, contraseña incorrecta y usuario desactivado: es deliberado, no
  un descuido. No intentes distinguir los casos en la UI.
- **400** cuerpo inválido, incluido **cualquier campo no declarado** (los
  esquemas son `strict`). Mandar `{...,"esAdmin":true}` da 400.
- **429** demasiados intentos fallidos (10 por 15 min, por IP+email). Los
  logins exitosos no consumen cupo.

### `POST /auth/refresh`

Sin cuerpo y **sin** `Authorization`. La credencial es la cookie.

```jsonc
// 200 — misma forma exacta que /auth/login
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "usuario": { "idUsuario": "uuid", "email": "...", "nombre": "...",
               "roles": ["usuario_cliente"], "permisos": [ /* ... */ ],
               "esAgente": false }
}
```

- **401** `Sesion no iniciada` (sin cookie) o `Sesion expirada` (cookie
  vencida, inválida, o de un usuario desactivado). En ambos casos: al login.
- El refresh token **se rota** en cada canje: la respuesta trae una cookie
  nueva. No requiere nada del frontend, pero quiere decir que dos pestañas
  refrescando en paralelo se pisan la cookie; la última gana y las dos
  terminan con sesión válida.
- Un access token puesto en la cookie se rechaza con 401 (se valida `typ`).

### `GET /auth/yo`

Devuelve el objeto `usuario`, recargado desde la base. Requiere un access
token válido, así que **no sirve para arrancar la app** (después de un F5 no
hay token con que firmarlo): para eso es `/auth/refresh`.

Úsalo cuando ya tenés sesión y querés revalidar permisos sin rotar el refresh
token — por ejemplo al volver a una pestaña que estuvo mucho tiempo en
segundo plano.

### `POST /auth/logout`

**204** sin cuerpo. Borra la cookie de refresh.

---

## Permisos: cómo usarlos en la UI

`usuario.permisos` es la lista de módulos con `lectura`/`escritura`
**efectivos** (si el usuario tiene dos roles, gana el más permisivo).

Módulos posibles: `usuarios`, `partners`, `tickets`, `productos`, `precios`,
`comprobantes`, `archivos`.

```ts
const puede = (modulo: string, accion: 'lectura' | 'escritura') =>
  usuario.permisos.some((p) => p.modulo === modulo && p[accion]);
```

Esto sirve para **ocultar** lo que el usuario no puede usar, no para
protegerlo: el backend vuelve a chequear todo y devuelve 403. Una UI que
muestra un botón que siempre falla es peor que no mostrarlo, pero esconder el
botón no es la medida de seguridad.

`esAgente: true` = usuario interno de Basalto, ve todos los clientes.
`esAgente: false` = usuario de un cliente, ve **solo** lo de su partner.

---

## Tickets

### `GET /tickets`

Query params (todos opcionales):

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 20 | pedir más de 100 da 400 |
| `estado` | enum | — | el **código**: `nuevo`, `asignado`, `en_progreso`, `en_espera`, `resuelto`, `cerrado`, `cancelado` |
| `idCliente` | uuid | — | solo útil para agentes |

```jsonc
// 200
{
  "items": [
    {
      "idTicket": "uuid",
      "numero": "2",                 // string, no number (bigint)
      "titulo": "No me entra el sistema",
      "prioridad": "alta",
      "estado": "nuevo",             // codigo estable: para logica y filtros
      "estadoDescripcion": "Nuevo",  // texto para mostrar
      "cliente": "ACME Prueba S.A.",
      "fechaCreacion": "2026-12-04T01:05:00.000Z",
      "fechaCierre": null
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 20, "total": 1, "totalPaginas": 1 }
}
```

**`numero` viene como string.** Es el `bigint` del ticket, que es el número
que el usuario cita por teléfono o por mail. Mostrá ese, no el UUID.

**`estado` hace ida y vuelta.** El valor que devuelve el listado es el mismo
que acepta el query param, así que podés reusarlo como filtro sin mantener
ningún mapa. Para mostrar, usá `estadoDescripcion`. No uses la descripción
para lógica: cambia al renombrar un estado, el código no.

### `GET /tickets/:id`

Lo mismo (incluido `estado` + `estadoDescripcion`) más `descripcion`,
`idCliente`, `idAgente`.

- **404** si no existe **o si está fuera del alcance del usuario**. Un usuario
  de cliente que pide el UUID de un ticket ajeno recibe 404, no 403: un 403
  le confirmaría que ese UUID existe. En la UI, tratá ambos igual.
- **400** si el `id` no es un UUID válido.

### `POST /tickets`

```jsonc
// request
{
  "titulo": "No me entra el sistema",       // 3-150 caracteres
  "descripcion": "Error al iniciar sesion", // 1-10000 caracteres
  "prioridad": "alta",                      // baja|media|alta|critica, default media
  "idCliente": "uuid"                       // SOLO agentes, y es obligatorio para ellos
}
```

```jsonc
// 201 + header Location: /api/v1/tickets/<idTicket>
{ "idTicket": "uuid", "numero": "2" }
```

- Un **usuario de cliente** no manda `idCliente`: el backend le pone el suyo.
  Si manda uno ajeno → **403** y queda auditado.
- Un **agente** sí tiene que mandar `idCliente` → si falta, **400**.
- El ticket nace en estado `nuevo`.

---

## Partners

### `GET /partners`

Listado mínimo para poblar el selector de cliente del alta de tickets.
Requiere permiso `partners:lectura`.

Query params (todos opcionales):

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 50 | |
| `busqueda` | texto 1–100 | — | sobre razón social **y** código, sin distinguir mayúsculas |
| `clasificacion` | `cliente` \| `proveedor` | `cliente` | el default es el caso de uso: un proveedor no va en el selector de un ticket |

```jsonc
// 200
{
  "items": [
    { "idCliente": "uuid", "nombre": "ACME Prueba S.A.", "codigo": "ACMEP" }
  ],
  "paginacion": { "pagina": 1, "porPagina": 50, "total": 1, "totalPaginas": 1 }
}
```

**El campo se llama `idCliente`, no `idPartner`**, a propósito: es exactamente
el valor que espera `POST /tickets` en su campo `idCliente`. Lo que recibís es
lo que mandás, sin traducir nombres en el medio.

**Mismo endpoint para los dos tipos de usuario**, no hace falta ramificar el
formulario:

- **Agente**: ve todos los partners activos.
- **Usuario de cliente**: ve **solo el suyo**. El filtro es el mismo de
  tickets y vive en el SQL, así que buscar por el nombre de otro cliente
  devuelve 0 resultados, no un 403.

Solo devuelve partners con `activo = true`. Los comodines de `LIKE` (`%`, `_`)
que escriba el usuario se neutralizan: buscar `%` da 0 resultados, no la lista
completa.

---

## `GET /health`

**200** `{"estado":"ok"}` · **503** `{"estado":"degradado"}` si la base no
responde. No requiere token y a propósito no dice nada más: no expone
versiones ni dependencias.

---

## Forma de los errores

Siempre la misma, para cualquier código:

```jsonc
{
  "error": {
    "codigo": "NO_AUTORIZADO",
    "mensaje": "No tiene permisos sobre este modulo",
    "requestId": "95dfeeaf-e4b9-43b6-87e4-7949bef46226"
  }
}
```

### Errores de validación (400)

`campos` aparece solo en los 400. Cada entrada trae un **`codigo` estable**
con el que el frontend redacta el mensaje en español, más los parámetros del
límite incumplido:

```jsonc
{
  "error": {
    "codigo": "SOLICITUD_INVALIDA",
    "mensaje": "Datos de entrada invalidos",
    "requestId": "...",
    "campos": [
      { "campo": "titulo", "codigo": "min_longitud", "minimo": 3,
        "problema": "String must contain at least 3 character(s)" }
    ]
  }
}
```

**`problema` es texto crudo de Zod, en inglés, y cambia entre versiones de la
librería: no lo muestres y no lo compares.** Está solo para depurar. El
contrato es `codigo`.

| `codigo` | cuándo | extras |
|---|---|---|
| `requerido` | falta el campo | |
| `tipo_invalido` | tipo equivocado | |
| `min_longitud` / `max_longitud` | longitud de string | `minimo` / `maximo` |
| `min_valor` / `max_valor` | rango numérico | `minimo` / `maximo` |
| `uuid_invalido` | no es un UUID | |
| `email_invalido` | no es un email | |
| `formato_invalido` | otro formato de string | |
| `valor_no_permitido` | fuera del enum | `opciones` |
| `campo_no_permitido` | campo no declarado (`strict`) | `opciones` |
| `invalido` | cualquier otro caso | |

Los nueve primeros están verificados contra la API; `invalido` es el
comodín. Si te aparece seguido, avisame y le agrego un código propio.

**`requestId`**: viene también en el header `X-Request-Id` de toda respuesta.
Mostralo en los errores inesperados (un 500) — es lo que permite encontrar el
log exacto del servidor. Sin él, un reporte de usuario es imposible de rastrear.
El frontend puede además *enviar* su propio `X-Request-Id`
(`^[A-Za-z0-9_-]{8,64}$`) y el backend lo propaga.

| código | HTTP | |
|---|---|---|
| `SOLICITUD_INVALIDA` | 400 | validación |
| `NO_AUTENTICADO` | 401 | sin token, token vencido o inválido |
| `NO_AUTORIZADO` | 403 | autenticado pero sin permiso |
| `NO_ENCONTRADO` | 404 | no existe o fuera de alcance |
| `CONFLICTO` | 409 | |
| `DEMASIADAS_SOLICITUDES` | 429 | |
| `ERROR_INTERNO` | 500 | en producción el mensaje es genérico |

---

## CORS

Orígenes permitidos por `CORS_ORIGINS` en el `.env` del backend; por defecto
`http://localhost:3000`. Si el frontend corre en otro puerto hay que agregarlo
ahí o el navegador bloquea las llamadas. `credentials: true` está activo, así
que **`fetch` necesita `credentials: 'include'`** para que viaje la cookie de
refresh.

---

## Usuarios de prueba

Ya cargados en el contenedor local. Contraseña de ambos:
`ClaveDePrueba123`

| email | tipo | ve |
|---|---|---|
| `agente.prueba@basalto.com` | agente interno | todos los clientes |
| `cliente.prueba@acme.com` | usuario de cliente | solo ACME Prueba S.A. |

Son datos de desarrollo en un contenedor local. No sirven para nada fuera de
esta máquina.

---

## Pendientes del backend

Para que el frontend no los asuma disponibles:

- Módulos `productos`, `precios`, `comprobantes`, `archivos`: los permisos ya
  existen y se resuelven, pero **las rutas no están**. Responden `auth`,
  `tickets` y `partners` (solo el listado).
- `PATCH /tickets/:id` (cambio de estado, reasignación) y el hilo de
  `detalle_tickets`: no implementados.
