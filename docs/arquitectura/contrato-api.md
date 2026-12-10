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
`comprobantes`, `archivos`, `explorador`.

`archivos` y `explorador` son dos módulos a propósito: `archivos` habilita
subir y bajar el adjunto de un ticket propio (lo necesita un usuario de
cliente), `explorador` habilita navegar el árbol de archivos de todos los
clientes. Ver *Explorador de archivos*.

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
      "agente": { "idAgente": "uuid", "nombre": "Agente Prueba" },  // o null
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

Todo lo del listado más:

```jsonc
{
  // ... campos del listado ...
  "descripcion": "Error al iniciar sesion desde ayer",
  "idCliente": "uuid",
  "fechaActualizacion": "2026-12-04T01:27:46.621Z",
  "transicionesPosibles": [
    { "estado": "en_espera", "descripcion": "En espera de cliente" },
    { "estado": "resuelto",  "descripcion": "Resuelto" },
    { "estado": "cancelado", "descripcion": "Cancelado" }
  ],
  "puedeGestionar": true
}
```

**`transicionesPosibles`** son los estados a los que **este usuario** puede
mover **este ticket**, ya filtrados por la máquina de estados y por el rol. El
panel no tiene que reimplementar ninguna regla: pinta un botón por entrada.
**Lista vacía = no hay acciones de estado disponibles**, y es un caso normal
(un ticket cerrado, o un usuario de cliente en un ticket que todavía no está
resuelto).

**`puedeGestionar`** es `true` solo para agentes internos: indica si puede
cambiar `prioridad` y `idAgente`. Un usuario de cliente recibe `false` y un
403 si lo intenta igual.

**`fechaActualizacion`** es el testigo de concurrencia — ver `PATCH`.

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

### `PATCH /tickets/:id`

Actualización parcial. Los tres campos son opcionales pero **hay que mandar al
menos uno** de `estado`, `prioridad`, `idAgente` (un PATCH vacío da 400).

```jsonc
// request — mandar solo lo que cambia
{
  "estado": "en_progreso",                          // codigo, opcional
  "prioridad": "critica",                           // opcional
  "idAgente": "uuid",                               // o null para desasignar
  "fechaActualizacion": "2026-12-04T01:27:46.621Z"  // testigo, opcional
}
```

Semántica de cada campo, confirmada:

- **Omitir una clave = no tocar ese campo.** No mandes `undefined`; los
  esquemas son `strict` y una clave no declarada da 400.
- **`"idAgente": null` = desasignar**, explícitamente distinto de omitirla.
- **Es todo o nada.** Un solo `UPDATE`: si algo falla, no queda nada aplicado.
  Podés decirle al usuario con certeza que no se aplicó ningún cambio.

**Devuelve 200 con el detalle completo ya actualizado** (incluidos
`estadoDescripcion`, `fechaCierre`, `agente` y las `transicionesPosibles`
nuevas). No hace falta un GET después, así que no hay ventana donde la
pantalla muestre datos viejos.

#### Concurrencia

`fechaActualizacion` es optimistic locking. Mandá el valor que trajo el
detalle; si alguien modificó el ticket en el medio, la API responde **409**:

```jsonc
{ "error": { "codigo": "CONFLICTO",
             "mensaje": "El ticket fue modificado por otra persona. Recarga y volve a intentar.",
             "requestId": "..." } }
```

Si **omitís** `fechaActualizacion` no se verifica nada y gana el último que
escribe, en silencio. Es opcional para no romper clientes simples, pero
mandalo: dos agentes sobre el mismo ticket es el caso normal, no el raro.

Nota técnica: el valor se compara truncado al **milisegundo**. `timestamptz`
guarda microsegundos pero un `Date` de JavaScript no llega ahí, así que sin
truncar ningún testigo coincidiría nunca.

#### Códigos de error

| situación | código | |
|---|---|---|
| transición no permitida | **409** `CONFLICTO` | el cuerpo es válido; lo que no encaja es el estado actual del recurso |
| testigo de concurrencia desactualizado | **409** `CONFLICTO` | |
| estado inexistente (`"estado":"inventado"`) | **400** `valor_no_permitido` | no pasa la validación del enum |
| PATCH vacío | **400** | |
| usuario de cliente toca `prioridad` o `idAgente` | **403** `NO_AUTORIZADO` | queda auditado |
| `idAgente` que no existe o está inactivo | **400** | |
| ticket fuera de alcance | **404** | |

La diferencia 409 / 400 importa para redactar el mensaje: **409 = "el ticket
cambió o no está en condiciones"** (recargar y reintentar), **400 = "la
petición está mal formada"** (no reintentar igual).

### Máquina de estados

Hay máquina de estados, y la API es la única autoridad. Esto es informativo
—usá `transicionesPosibles`, no esta tabla— pero sirve para entender el flujo:

| desde | un AGENTE puede ir a | un USUARIO DE CLIENTE puede ir a |
|---|---|---|
| `nuevo` | `asignado`, `en_progreso`, `cancelado` | — |
| `asignado` | `en_progreso`, `en_espera`, `cancelado` | — |
| `en_progreso` | `en_espera`, `resuelto`, `cancelado` | — |
| `en_espera` | `en_progreso`, `resuelto`, `cancelado` | — |
| `resuelto` | `cerrado`, `en_progreso` (reapertura) | `cerrado` (confirmar) |
| `cerrado` | — | — |
| `cancelado` | — | — |

`cerrado` y `cancelado` son definitivos: no tienen salida. Para reabrir algo
cerrado se abre un ticket nuevo citando el anterior.

`fechaCierre` se completa al entrar a un estado final (`cerrado`, `cancelado`)
y se limpia al reabrir. `resuelto` **no** es final: el ticket está resuelto
pero pendiente de confirmación.

### Hilo del ticket

El recurso se llama `detalles`, como la tabla `detalle_tickets`.

#### `GET /tickets/:id/detalles`

Query: `pagina` (1), `porPagina` (50, máx 100). **Orden ascendente por fecha.**

```jsonc
// 200
{
  "items": [
    {
      "idDetalle": "uuid",
      "cuerpo": "Ya revisamos el acceso, proba de nuevo",
      "tipo": "mensaje",             // mensaje | comentario | resolucion
      "esInterno": false,
      "idCitado": null,              // detalle del mismo ticket al que responde
      "autor": { "idUsuario": "uuid", "nombre": "Agente Prueba" },
      "fechaCreacion": "2026-12-04T15:30:00.000Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 50, "total": 3, "totalPaginas": 1 }
}
```

#### `POST /tickets/:id/detalles`

```jsonc
{
  "cuerpo": "Sigue sin funcionar",   // 1-10000 caracteres, obligatorio
  "esInterno": false,                // default false; solo agentes pueden true
  "tipo": "mensaje",                 // default mensaje; solo agentes lo cambian
  "idCitado": "uuid"                 // opcional, debe ser del MISMO ticket
}
```

**201** `{ "idDetalle": "uuid" }`.

- `idCitado` de otro ticket da **400** `El detalle citado no pertenece a este ticket`.
- Ticket fuera de alcance da **404**.
- **Comentar no cambia el estado del ticket.** No hay efectos secundarios: si
  querés mover el estado, es un `PATCH` aparte. No tenés que recargar el
  detalle después de comentar.

#### Notas internas — importante

**Sí existe la distinción**, y el backend la filtra.

`esInterno: true` es una nota visible **solo para agentes internos**. Para un
usuario de cliente esas entradas **se excluyen en la consulta SQL**: no salen
de la base y no llegan al navegador. No las ocultes en la UI, no están.

Verificado: un hilo con 3 entradas (1 interna) devuelve `total: 3` al agente y
`total: 2` al usuario de cliente.

Si un usuario de cliente manda `esInterno: true` o `tipo: "resolucion"`, los
valores **se fuerzan** a `false` / `"mensaje"` en lugar de rechazar la
petición: un campo de más no debería hacerle fallar un comentario legítimo.

En la base la columna es `visibilidad` (true = la ve el cliente). La API la
expone invertida como `esInterno` porque un booleano llamado "visibilidad"
invita a equivocarse de signo.

---

## Agentes

### `GET /agentes`

Listado para el selector de asignación. Query: `pagina`, `porPagina` (50, máx
100), `busqueda` (sobre nombre y email).

```jsonc
// 200
{
  "items": [
    { "idAgente": "uuid", "nombre": "Agente Prueba", "email": "agente.prueba@basalto.com" }
  ],
  "paginacion": { "pagina": 1, "porPagina": 50, "total": 2, "totalPaginas": 1 }
}
```

El campo es `idAgente`, el mismo nombre que acepta `PATCH /tickets/:id`.

**Un usuario de cliente recibe 403**, no una lista vacía: la nómina interna no
es algo que deba poder enumerar, aunque tenga lectura sobre tickets. Escondé
el selector cuando `puedeGestionar` sea `false` — pero el control real es el
403, no el `display:none`.

Solo devuelve agentes activos cuyo usuario también esté activo.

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

**Alcance.** El filtro vive en el SQL, igual que en tickets: quien esté
habilitado sobre un subconjunto de partners solo ve ésos, y buscar el nombre
de otro devuelve 0 resultados en lugar de un 403.

**El rol `usuario_cliente` ya NO tiene `partners:lectura`** y recibe **403**
en este módulo. Se le había concedido para que el selector de cliente del alta
de tickets fuera uno solo para los dos tipos de usuario, pero resultó
innecesario: a un usuario de cliente no se le muestra ese selector, porque no
manda `idCliente` (el backend le pone el suyo). Con el permiso puesto, el menú
le mostraba una sección "Clientes" con una sola fila: su propia organización.

Se quitó por menor privilegio (A.5.15). Si en algún momento hace falta una
pantalla "mi organización", se vuelve a conceder en `db/seed.sql` y el alcance
por SQL ya garantiza que vea solo el suyo.

Solo devuelve partners con `activo = true`. Los comodines de `LIKE` (`%`, `_`)
que escriba el usuario se neutralizan: buscar `%` da 0 resultados, no la lista
completa.

### `GET /partners/:id`

Detalle. Requiere permiso `partners:lectura`, igual que el listado.

```jsonc
// 200
{
  "idCliente": "uuid",
  "nombre": "ACME Prueba S.A.",
  "codigo": "ACMEP",
  "clasificacion": "cliente",          // cliente | proveedor
  "tipo": "Empresa",                   // descripcion de tipos_partners
  "activo": true,
  "potencial": false,                  // true = prospecto
  "cuit": "30711234567",               // o null
  "telefono": "1145678900",            // o null
  "mail": "contacto@acmeprueba.com",   // o null
  "condicionIva": "responsable inscripto",  // o null
  "origen": "referido",                // o null
  "contacto": { "nombre": "...", "email": "..." },  // o null
  "fechaAlta": "2026-12-04T01:02:11.719Z",
  "fechaBaja": null
}
```

- **404** si no existe **o si está fuera del alcance** del usuario. Mismo
  criterio que tickets: un 403 confirmaría que ese UUID es un partner real.
- **400** si el `id` no es un UUID válido.
- A diferencia del listado, **no filtra por `activo`**: el detalle de un
  partner dado de baja tiene que poder consultarse, porque un ticket viejo
  puede apuntar a él. Mirá el campo `activo` para mostrar el estado.
- `contacto` es el contacto principal designado (`partners.id_usuario_contacto`),
  que la base garantiza que pertenece a ese mismo partner. Es `null` si no hay
  ninguno designado.

---

## Usuarios

Todo el módulo requiere permiso sobre `usuarios`: `lectura` para consultar,
`escritura` para crear y editar. **"Ser administrador" y "tener
`usuarios:escritura`" son la misma condición** — no hay un rol especial ni un
flag aparte. Usá `puede('usuarios','escritura')` sobre `usuario.permisos`.

### `GET /usuarios`

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 20 | |
| `busqueda` | texto 1–100 | — | sobre nombre **y** email |
| `activo` | `true` \| `false` | — | sin filtro muestra activos e inactivos |
| `esAgente` | `true` \| `false` | — | |
| `rol` | nombre de rol | — | |
| `idCliente` | uuid | — | usuarios habilitados sobre ese partner |

```jsonc
// 200
{
  "items": [
    {
      "idUsuario": "uuid",
      "email": "agente.prueba@basalto.com",
      "nombre": "Agente Prueba",
      "activo": true,
      "esAgente": true,
      "roles": ["agente"],
      "clientes": [ { "idCliente": "uuid", "nombre": "ACME Prueba S.A." } ],
      "fechaCreacion": "2026-12-04T01:02:11.719Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 20, "total": 4, "totalPaginas": 1 }
}
```

`activo` **no** tiene valor por defecto: el listado muestra activos e
inactivos. Esconder los desactivados haría invisible justo lo que hay que
revisar en una auditoría de accesos (A.5.18).

### `GET /usuarios/:id`

Todo lo del listado más `fechaActualizacion`, los **permisos efectivos**
(misma forma que en `/auth/yo`) y el estado de la invitación:

```jsonc
{
  // ... campos del listado ...
  "fechaActualizacion": "2026-12-04T15:00:00.000Z",
  "permisos": [ { "modulo": "tickets", "lectura": true, "escritura": true } ],
  "invitacion": {
    "pendiente": true,                              // sin usar y sin vencer
    "fechaExpiracion": "2026-12-07T15:00:00.000Z",
    "fechaUso": null                                // cuándo definió su clave
  }
}
```

**404** si no existe.

### Roles

El catálogo y su ABM completo están en la sección **Roles y permisos**.

En el alta y la edición de usuarios los roles se mandan **por nombre**, no por
UUID: `roles.nombre` es único y estable, y es lo que ya devuelve
`usuario.roles` en el login.

**No es una lista fija.** Un rol creado desde el ABM se puede asignar de
inmediato, sin desplegar nada. Si mandás un nombre que no existe: **400**
`valor_no_permitido` en `roles.<i>`, con `opciones` = los roles que sí existen.

### `POST /usuarios`

```jsonc
{
  "email": "nuevo@somosbasalto.com",   // único, se normaliza a minúsculas
  "nombre": "Nombre Completo",         // 2-120 caracteres
  "roles": ["agente"],                 // al menos uno, por nombre
  "esAgente": true,                    // default false
  "idClientes": []                     // partners habilitados
}
```

**No existe el campo `contrasena`.** Si lo mandás recibís **400** con
`codigo: "campo_no_permitido"`. La credencial la define siempre el titular.

Reglas de coherencia, validadas sobre el estado resultante:
- un **agente interno** no se habilita sobre clientes (`idClientes` vacío);
- un usuario que **no** es agente necesita al menos un `idCliente`.

```jsonc
// 201 + header Location
{
  "idUsuario": "uuid",
  "invitacion": {
    "token": "x7Qk…",                  // 43 caracteres, base64url
    "fechaExpiracion": "2026-12-07T15:00:00.000Z",
    "rutaCanje": "/definir-contrasena?token=x7Qk…"
  }
}
```

**El token viaja una sola vez, en esta respuesta.** No se guarda en claro en
ningún lado (en la base vive su SHA-256), así que no hay forma de volver a
mostrarlo: si se pierde, hay que reenviar la invitación. Mostralo una vez y
dejá copiarlo; no lo persistas en el navegador.

`rutaCanje` es relativa a propósito: el panel la compone con su propio origen.

- **409** `CONFLICTO` si el email ya existe (la colisión es
  case-insensitive, sobre `lower(email)`).
- **400** si hay `idClientes` que no corresponden a ningún partner.

### `PATCH /usuarios/:id`

```jsonc
{
  "nombre": "Nombre Nuevo",   // opcional
  "activo": false,            // desactivar es acá, no una ruta aparte
  "roles": ["agente"],        // reemplaza el conjunto completo
  "esAgente": true,
  "idClientes": ["uuid"]      // reemplaza el conjunto completo
}
```

Al menos un campo; un PATCH vacío da **400**. Devuelve **200** con el detalle
completo ya actualizado, igual que el PATCH de tickets.

**`email` no es editable**: es el identificador de la cuenta y cambiarlo sin
revalidar la casilla permitiría apropiarse de una sesión ajena. Si llega,
**400** `campo_no_permitido`.

`roles` e `idClientes` **reemplazan el conjunto**, no agregan. Mandá la lista
final completa.

#### Protección contra auto-bloqueo (A.8.2)

Dos cosas que el propio administrador **no** puede hacerse a sí mismo, las dos
con **403**:

- desactivarse (`activo: false`);
- quitarse `usuarios:escritura` cambiando sus propios roles.

Sin eso, un descuido deja el sistema sin nadie que pueda administrar accesos y
solo se arregla con SQL a mano. Confirmar su propio rol de administrador sí
funciona (200).

Al desactivar un agente **no se borra** su fila de `agentes`, se marca
inactiva: los tickets históricos tienen que seguir mostrando quién los
atendió. Lo mismo con los vínculos a clientes.

### `POST /usuarios/:id/invitacion`

Reenvía la invitación, **invalidando la anterior** (hay una sola vigente por
usuario). **201** `{ "invitacion": { … } }`, misma forma que en el alta.

**409** si el usuario **ya definió su contraseña**: esto no sirve para
restablecer una clave. Un reenvío sobre una cuenta activa sería un camino para
apropiarse de ella sin conocer su credencial. El restablecimiento de
contraseña es otra cosa y todavía no existe.

---

## Invitaciones (público)

Estas dos rutas **no llevan `Authorization`**: se llaman cuando el usuario
todavía no tiene credencial. La credencial *es* el token. Llevan el limitador
estricto de `/auth` (10 intentos por ventana).

### `GET /auth/invitacion/:token`

```jsonc
{ "valida": true }
```

Siempre **200**. No revela a quién pertenece el token ni su email: solo si es
canjeable. Usalo para no pedirle una contraseña que no vas a poder guardar.

### `POST /auth/invitacion/canjear`

```jsonc
{ "token": "x7Qk…", "contrasena": "al menos 12 caracteres" }
```

**204** sin cuerpo. **No devuelve sesión**: el usuario inicia sesión
normalmente con la clave que acaba de definir, por `POST /auth/login`.

- **401** si el token no existe, ya se usó o venció. Mensaje único para los
  tres casos.
- **409** si dos canjes llegan a la vez con el mismo token: pasa uno solo.
- **400** si la contraseña tiene menos de 12 o más de 128 caracteres.

Verificado: tras el canje la clave vieja no sirve y la nueva sí; reusar el
token da 401.

---

## Roles y permisos

ABM completo. Todo requiere permiso sobre el módulo `usuarios`: `lectura` para
consultar, `escritura` para crear, editar y borrar. **Administrar roles *es*
administrar accesos**, así que no son dos permisos distintos.

### `GET /roles`

Sin parámetros y sin paginación: los roles son pocos y la pantalla los quiere
todos.

```jsonc
// 200
{
  "items": [
    {
      "idRol": "uuid",
      "nombre": "administrador",        // identificador estable, NO editable
      "descripcion": "Acceso total al sistema",
      "esDelSistema": true,             // no se borra ni se renombra
      "cantidadUsuarios": 2,            // activos E inactivos
      "fechaActualizacion": "2026-12-06T12:00:00.000Z",  // testigo del PATCH
      "permisos": [
        { "modulo": "usuarios",     "lectura": true, "escritura": true },
        { "modulo": "partners",     "lectura": true, "escritura": true },
        { "modulo": "tickets",      "lectura": true, "escritura": true },
        { "modulo": "productos",    "lectura": true, "escritura": true },
        { "modulo": "precios",      "lectura": true, "escritura": true },
        { "modulo": "comprobantes", "lectura": true, "escritura": true },
        { "modulo": "archivos",     "lectura": true, "escritura": true }
      ]
    }
  ]
}
```

**`permisos[]` viene siempre completo**, con los módulos en `false` incluidos.
Sale de la tabla `modulos` con un `LEFT JOIN`, así que es el catálogo de
módulos *y* la matriz en la misma llamada: no hay una segunda fuente con la que
desincronizarse, y el día que se agregue un módulo la matriz lo dibuja sola.
No hace falta un `GET /modulos` ni un `?incluirPermisos`.

**`cantidadUsuarios` cuenta activos e inactivos.** Contar solo activos haría
que un rol "sin usuarios" se pueda borrar mientras hay cuentas inactivas que lo
referencian, y reactivar una de esas cuentas la dejaría sin roles.

### `GET /roles/:id`

Exactamente el mismo objeto que un item del listado, no un superset.
**404** si no existe, **400** `uuid_invalido` si el id no es un UUID.

### `POST /roles`

```jsonc
{
  "nombre": "facturacion",             // ^[a-z][a-z0-9_]{2,39}$, único (case-insensitive)
  "descripcion": "Emite y consulta comprobantes",   // 3 a 200
  "permisos": [ /* la matriz; los módulos omitidos quedan en false */ ]
}
```

**201** `{ "idRol": "uuid" }` + header `Location`. Solo el id, igual que
`POST /tickets` y `POST /usuarios`.

| situación | respuesta |
|---|---|
| nombre fuera del patrón | **400** `formato_invalido` |
| nombre ya existe | **409** con el nombre en el `mensaje` |
| `escritura: true` con `lectura: false` | **400**, campo `permisos.<i>.escritura` |
| módulo inexistente | **400** `valor_no_permitido`, campo `permisos.<i>.modulo`, con `opciones` = módulos válidos |
| campo no declarado | **400** `campo_no_permitido` |
| conceder un permiso que no tenés | **403** `escalada_privilegio` (ver abajo) |

**Grafía de `campos[].campo` dentro de arrays: `permisos.3.escritura`** —
notación con punto e índice numérico, sin corchetes. Es lo que ya produce el
middleware de validación para cualquier array, así que vale igual para
`roles.0` en `POST /usuarios`.

### `PATCH /roles/:id`

```jsonc
{
  "descripcion": "...",                               // opcional
  "permisos": [ /* la matriz completa */ ],           // opcional
  "fechaActualizacion": "2026-12-06T12:00:00.000Z"    // testigo, opcional
}
```

Al menos uno de `descripcion` o `permisos`; un PATCH vacío da **400**.
Devuelve **200** con el rol completo.

- **`nombre` no existe en este cuerpo.** Mandarlo da **400**
  `campo_no_permitido`. El nombre es el identificador en uso (viaja en
  `POST /usuarios`, en `GET /usuarios?rol=` y en `usuario.roles`), y el panel
  reconoce al rol administrador por su nombre para deshabilitar las casillas de
  auto-bloqueo: renombrarlo apagaría esa guarda sin ningún error visible.
- **`permisos` reemplaza el conjunto completo**, no fusiona.
- **Editar los permisos de un rol del sistema da 200**: es el caso normal. Lo
  único prohibido en un rol del sistema es renombrarlo y borrarlo.
- **Concurrencia**: mismo mecanismo que tickets. Mandá el
  `fechaActualizacion` que trajo el rol; si alguien lo modificó en el medio,
  **409**. Si lo omitís, gana el último que escribe. El `UPDATE` corre siempre,
  así que un cambio que solo toca la matriz también invalida el testigo.

#### Los dos 403, y cómo distinguirlos

Ambos son `codigo: "NO_AUTORIZADO"`, así que el panel no puede diferenciarlos
por ahí. **Traen `campos[]`** —es la única forma— y se distinguen por
`campos[0].codigo`:

| `campos[0].codigo` | qué pasó |
|---|---|
| *(sin `campos`)* | no tenés `usuarios:escritura`. El 403 genérico de siempre |
| `auto_bloqueo` | el cambio te dejaría sin `usuarios:escritura` efectivo |
| `escalada_privilegio` | intentaste conceder un permiso que vos no tenés |

```jsonc
// 403 auto-bloqueo
{
  "error": {
    "codigo": "NO_AUTORIZADO",
    "mensaje": "Ese cambio te dejaria sin acceso a la administracion de usuarios, y nadie podria devolvertelo.",
    "requestId": "...",
    "campos": [ { "campo": "permisos", "codigo": "auto_bloqueo", "problema": "..." } ]
  }
}
```

**Cómo se evalúa el auto-bloqueo**: se simula la matriz propuesta sobre *todos*
los roles del usuario que pide el cambio y se recalculan sus permisos
efectivos. Si el resultado lo deja sin `usuarios:escritura`, 403. Quitarle
`usuarios:escritura` al rol `administrador` es inofensivo —y se permite— para
quien además tiene otro rol que se lo concede. Si el actor no tiene el rol que
está editando, la guarda no se aplica.

No cubre dejar a **otro** administrador sin acceso. Una guarda global
("siempre al menos un usuario activo con `usuarios:escritura`") sería más
fuerte y queda pendiente.

### `DELETE /roles/:id`

**204** sin cuerpo.

| situación | respuesta |
|---|---|
| es un rol del sistema | **409** con el nombre en el `mensaje` |
| tiene usuarios asignados | **409**, con la cantidad: `El rol "x" tiene 3 usuarios asignados. Reasignalos antes de borrarlo.` |
| no existe | **404** |

Los dos impedimentos son **409 y no 403** a propósito: no dependen de quién
pide —están prohibidos para todos, por el estado del recurso— y los dos
necesitan explicarse con un texto propio, que es algo que solo `CONFLICTO`
puede hacer.

Borrado **físico**. El asiento de auditoría guarda el nombre y la matriz que
tenía, así que el historial no queda apuntando a nada.

### Auditoría

`rol.creado`, `rol.modificado` y `rol.eliminado` se registran con: id y
**email** del actor, `idRol`, `nombre`, el **diff de la matriz** (`{ modulo,
desde, hacia }` con notación `rw`/`r-`/`--`), el `requestId` y la marca de
tiempo UTC. Vive en el log estructurado (`canal: "auditoria"`), no en una tabla
— que ese destino sea append-only con retención definida sigue pendiente y está
anotado en `docs/seguridad/ISO-27001-controles.md`.

---

## Archivos adjuntos

Subida en **dos pasos**: primero se sube el archivo, después se vincula al
crear el ticket o la entrada del hilo. Así el panel puede subir mientras el
usuario escribe, mostrar progreso por archivo y dejar sacar uno antes de
enviar — y si la validación del ticket falla, los adjuntos no se re-suben.

### `POST /archivos`

**El único endpoint multipart de toda la API.** El resto es JSON puro.

```
POST /api/v1/archivos
Content-Type: multipart/form-data
campo: "archivo"   (uno por llamada)
```

Permiso: `archivos:escritura`.

```jsonc
// 201
{
  "idArchivo": "uuid",
  "nombre": "presupuesto.pdf",      // el nombre original, para mostrar
  "mimeType": "application/pdf",    // el tipo DETECTADO, no el declarado
  "tamanoBytes": 48213
}
```

El archivo queda en un área de pendientes, sin vínculo todavía.

**El tipo se determina por contenido**, leyendo los bytes iniciales. No se
confía ni en la extensión ni en el `Content-Type` del multipart: las dos las
elige el cliente. Un `.exe` renombrado a `.pdf` se rechaza con **400**
`valor_no_permitido`, y un `.html` se guarda como `text/plain`.

| extensiones | |
|---|---|
| `pdf` `png` `jpg` `jpeg` `webp` `docx` `xlsx` | por firma de bytes |
| `txt` `csv` | sin firma: se valida UTF-8 válido y sin bytes NUL |

Límite: **10 MB por archivo** (`ARCHIVOS_TAMANO_MAX_MB`). Lo aplica el parser
*antes* de leer el cuerpo completo, así que un archivo de 50 MB se corta —
pero del lado del navegador la subida ya se gastó: validá el tamaño antes de
mandar.

Un archivo subido y nunca vinculado se borra a las **24 horas**
(`ARCHIVOS_TTL_PENDIENTES_HORAS`).

**No hay análisis antivirus.** Está declarado como hallazgo abierto en
`docs/seguridad/ISO-27001-controles.md`, no como resuelto.

### Vincular: `idArchivos` en el alta

```jsonc
POST /tickets                  { ..., "idArchivos": ["uuid", ...] }
POST /tickets/:id/detalles     { ..., "idArchivos": ["uuid", ...] }
```

Opcional, máximo **5 por llamada**. Al vincular, el archivo se mueve a su
ubicación definitiva en una sola transacción con el alta: si el ticket no se
crea, no se vincula nada.

Da **400** si alguno de los ids: no existe, **no es tuyo**, **ya está
vinculado**, o viene repetido en la misma lista. Los tres primeros casos
responden igual, sin decir cuál — distinguirlos permitiría sondear qué UUIDs
existen y de quién son.

Un adjunto de una entrada **hereda su visibilidad**: el archivo de una nota
interna no se le muestra ni se le descarga a un usuario de cliente.

### Leer: `adjuntos[]`

```jsonc
// GET /tickets/:id
{
  // ...
  "adjuntos": [
    { "idArchivo": "uuid", "nombre": "presupuesto.pdf",
      "mimeType": "application/pdf", "tamanoBytes": 48213,
      "idDetalle": null }       // null = cuelga del ticket
  ]
}
```

En el detalle vienen **todos** los del ticket y de sus entradas. En
`GET /tickets/:id/detalles`, **cada entrada trae su propio `adjuntos[]`** (una
sola consulta para todo el hilo, no N+1).

**Sin la ruta, a propósito.** El panel nunca construye la URL de un archivo:
pide `GET /archivos/:id`. Así, mover el almacenamiento a S3 no afecta al
cliente.

### `GET /archivos/:id`

Permiso: `archivos:lectura` **más el mismo alcance que tickets**.

```
Content-Disposition: attachment; filename="real.pdf"; filename*=UTF-8''real.pdf
X-Content-Type-Options: nosniff
Content-Type: <el tipo detectado>
Cache-Control: private, no-store
```

**Nunca inline y nunca estático.** Servir inline un SVG o un HTML subido por
un usuario desde el origen de la API sería XSS almacenado, y eso importa
aunque el panel no los muestre: la URL se abre sola.

**404** si el archivo no existe, si está fuera del alcance del usuario, o si
cuelga de una nota interna y el usuario no es agente. Los tres responden
igual: un 403 confirmaría que el archivo existe.

### Dónde viven los archivos

```
<ARCHIVOS_RAIZ>/_pendientes/<idArchivo>.<ext>
<ARCHIVOS_RAIZ>/clientes/<codigo>_<idCliente>/tickets/<idTicket>/<idArchivo>.<ext>
```

Esa es la ruta **en disco**, que no es la misma cosa que el árbol del
explorador: el explorador se arma desde los vínculos en la base
(`archivos_detalle_tickets` y `comprobantes.id_archivo`), no leyendo
directorios, y por eso puede agrupar por tipo de comprobante sin que exista
un directorio por tipo.

En la base se guarda **solo la parte relativa**.

El segmento del cliente usa el **`codigo`** del partner y no su razón social:
es legible para quien entre por SSH, pero estable frente a un cambio de
denominación, sin colisiones y sin caracteres que haya que escapar. La razón
social es texto libre editable, y usarla como nombre de directorio sería
entrada de usuario en una ruta de sistema de archivos. Aun así el `codigo` se
sanitiza antes de usarse.

**El nombre original nunca se usa en disco**: va en `archivos.nombre` y se usa
solo para mostrar y para el `Content-Disposition`. En disco el nombre es el
UUID.

La raíz es un **volumen propio** (`bsg_archivos`), no un bind mount del
repositorio, y no está servida estáticamente por nadie.

---

## Explorador de archivos

Permiso **`explorador`**, que NO es `archivos`.

### Por qué son dos permisos

Son dos cosas distintas y hacía falta poder cerrar una sin cerrar la otra:

| permiso | para qué | quién lo necesita |
|---|---|---|
| `archivos` | `POST /archivos`, `GET /archivos/:id` — subir y bajar el adjunto de un ticket propio | cualquiera que use la mesa de ayuda, **incluido un usuario de cliente** |
| `explorador` | `GET /archivos`, `GET /archivos/arbol` — navegar el árbol de archivos de todos los clientes | back office |

Con un solo permiso, revocarle `archivos` al rol `usuario_cliente` para
cerrarle el explorador **le rompía la descarga de los adjuntos de sus propios
tickets**, que el panel ya tiene andando. Separarlo es lo que permite las dos
cosas a la vez (menor privilegio, A.5.15).

Decisión del usuario: *«tiene que haber un rol que administre el acceso a este
módulo»*. El módulo aparece en la grilla de `/roles` como cualquier otro, así
que **quién entra se administra desde el ABM de roles, sin tocar SQL**.

Reparto inicial (`db/migraciones/005-modulo-explorador.sql`):

| rol | lectura | escritura |
|---|---|---|
| `administrador` | sí | sí |
| `administrativo` | sí | sí |
| `agente` | sí | no |
| `usuario_cliente` | **no** | no |

`escritura` todavía no habilita ninguna operación — ver *No hay borrado*.

### El alcance está en el SQL igual

Aunque hoy `usuario_cliente` no tenga el permiso, el listado y el árbol
filtran por `partnersHabilitados` **dentro de la consulta**, con el mismo
criterio que los tickets, y excluyen los adjuntos de notas internas para
quien no es agente. El permiso es administrable: el día que alguien se lo
conceda a un rol externo, el alcance tiene que estar ya puesto. Está probado
concediéndolo a mano y verificando que el usuario de cliente sigue viendo
solo lo suyo.

### `GET /archivos`

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 30 | |
| `busqueda` | texto 1–100 | — | sobre el nombre original |
| `tipo` | `imagen` \| `documento` \| `planilla` \| `texto` \| `otro` | — | familia, no mime exacto |
| `origen` | `ticket` \| `comprobante` | — | de qué cuelga |
| `idCliente` | uuid | — | |
| `idTicket` | uuid | — | no se combina con `origen=comprobante` (400) |
| `tipoComprobante` | `PPTO` \| `R` \| `FC` \| `FCE` \| `NC` \| `NCE` \| `ND` \| `RC` \| `OP` | — | no se combina con `origen=ticket` (400) |
| `desde` / `hasta` | `AAAA-MM-DD` | — | sobre `fechaCreacion`, **`hasta` inclusivo** |

`csv` cae en la familia **`texto`**, no en `planilla`: el panel lo
previsualiza como texto plano igual que un `.txt`, y la coherencia entre el
filtro y lo que se ve al abrirlo importa más que la taxonomía. `planilla` es
solo `xlsx`.

```jsonc
// 200
{
  "items": [
    {
      "idArchivo": "uuid",
      "nombre": "presupuesto-acme.pdf",   // el original, para mostrar
      "mimeType": "application/pdf",
      "tamanoBytes": 48213,
      "fechaCreacion": "2026-12-07T12:00:00.000Z",
      "propietario": { "idUsuario": "uuid", "nombre": "Agente Prueba" },
      "cliente": { "idCliente": "uuid", "nombre": "ACME Prueba S.A.", "codigo": "ACMEP" },
      "origen": "ticket",                 // ticket | comprobante
      "ticket": { "idTicket": "uuid", "numero": "5", "titulo": "No me entra el sistema" },
      "comprobante": null
    },
    {
      "idArchivo": "uuid",
      "nombre": "factura-test.pdf",
      "mimeType": "application/pdf",
      "tamanoBytes": 17,
      "fechaCreacion": "2026-12-07T10:40:00.000Z",
      "propietario": { "idUsuario": "uuid", "nombre": "Administrador" },
      "cliente": { "idCliente": "uuid", "nombre": "ACME Prueba S.A.", "codigo": "ACMEP" },
      "origen": "comprobante",
      "ticket": null,
      "comprobante": {
        "idComprobante": "uuid",
        "tipo": "FC",
        "tipoDescripcion": "Factura",
        "etiqueta": "FC A 00001-00000042"
      }
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 30, "total": 8, "totalPaginas": 1 }
}
```

**Sin `ruta`**, como se acordó. El panel nunca construye la URL de un archivo:
pide `GET /archivos/:id`.

`cliente` nunca es `null`: un archivo que no cuelga de nada **no se lista**
(ver abajo), así que siempre hay un cliente del que depende. `ticket` y
`comprobante` son excluyentes y `origen` dice cuál mirar.

**`tipoDescripcion` viene también acá**, en el listado y en el árbol, y no es
redundante con el módulo de comprobantes: estas dos rutas las gobierna el
permiso **`explorador`**, no `comprobantes`. Un rol de back office que navegue
archivos sin tener lectura sobre comprobantes no puede pedir
`GET /configuracion/comprobantes/tipos`, así que sin el campo su única opción
sería un mapa de nombres a mano — exactamente lo que se desincroniza cuando
alguien renombra un tipo. Hoy los dos roles del seed tienen los dos permisos,
pero `explorador` existe como módulo separado justamente para que haya roles
que tengan uno y no el otro.

Sale de `tipos_comprobantes.descripcion` y cae al código si faltara la fila,
igual que en el módulo de comprobantes.

`propietario` **sí** puede ser `null`: `archivos.id_propietario` es
`ON DELETE SET NULL`, así que un archivo sobrevive al usuario que lo subió.

### `GET /archivos/arbol`

El árbol que definió el usuario:

```
<cliente>/
  comprobantes/<tipo de comprobante>/   ← solo los tipos QUE EXISTEN
  tickets/<idTicket>/
```

Acepta `idCliente` para traer un solo nodo. **No se pagina**: es la lista de
carpetas a dibujar, y una carpeta a medias no sirve para navegar. Mandar
`pagina` o `porPagina` da **400**.

```jsonc
// 200
{
  "items": [
    {
      "idCliente": "uuid",
      "nombre": "ACME Prueba S.A.",
      "codigo": "ACMEP",
      "cantidadArchivos": 7,            // total del cliente
      "comprobantes": [ { "tipo": "FC", "tipoDescripcion": "Factura", "cantidadArchivos": 1 } ],
      "tickets": [
        { "idTicket": "uuid", "numero": "10", "titulo": "test", "cantidadArchivos": 2 },
        { "idTicket": "uuid", "numero": "5",  "titulo": "No me entra el sistema",
          "cantidadArchivos": 4 }
      ]
    }
  ]
}
```

**Solo aparecen las carpetas que existen**: un cliente sin archivos no sale
del todo, y un cliente con solo adjuntos de tickets trae `comprobantes: []`.
Los conteos ya respetan el alcance y la visibilidad de notas internas, así
que para un usuario de cliente el ticket que tiene 4 archivos puede contar 3.

Los `tickets` vienen por número descendente y los `comprobantes` por tipo.

### No se muestran los archivos sin vincular

Decisión del usuario. Son subidas abandonadas de la subida en dos pasos:
alguien eligió un archivo y no envió el formulario. Los sigue levantando la
limpieza por TTL (`ARCHIVOS_TTL_PENDIENTES_HORAS`, 24 por defecto).

### No hay borrado

Es consecuencia de dos decisiones del usuario, no un pendiente:

1. solo se podrían borrar los archivos **sin vincular** — un adjunto de un
   ticket no, porque `archivos_detalle_tickets` es `ON DELETE RESTRICT` y
   borrarlo rompería el hilo;
2. los archivos sin vincular **no se muestran** en el explorador.

Juntas dejan al borrado sin ningún objetivo alcanzable: lo único borrable es
justamente lo que no se lista. Así que **no se expone `DELETE /archivos/:id`**
y el explorador no lleva botón de borrar.

Si alguna vez se quiere un "desvincular y borrar", es otra funcionalidad: hay
que decidir qué pasa con la entrada del hilo que lo mencionaba.

### Las descargas ya se auditan

`GET /archivos/:id` registra `accion: 'datos.exportados'` con `idUsuario`,
`idEntidad` (el archivo), `nombre`, `ip` y `requestId` (A.8.15). No hacía
falta agregar nada.

### La rama de comprobantes está implementada pero casi vacía

`comprobantes.id_archivo` ya existe en el esquema, así que el explorador la
resuelve de verdad. Pero **el módulo de comprobantes no está implementado**:
no hay endpoint que cree uno. `db/datos-prueba.sql` deja **una** fila de
comprobante con su PDF para que la rama tenga contenido; fuera de eso, todo
cliente va a traer `comprobantes: []` hasta que ese módulo exista.

---

## Productos

Permiso `productos`: `lectura` para consultar, `escritura` para crear y editar.

### Las tres marcas son booleanos JSON de verdad

`compra`, `venta` e `inventario` llegan como `true` / `false`, **nunca** como
`"0"` / `"1"` ni `0` / `1`.

Esto hay que decirlo porque en la base eran `BIT(1)` hasta la migración 003.
`BIT` en PostgreSQL es una cadena de bits, y el driver de Node la entrega como
la **cadena** `"0"`, con lo cual `Boolean("0") === true`: todos los productos
habrían aparecido marcados en las tres, sin un solo error en ningún log. Se
migraron a `BOOLEAN`, así que el problema no está tapado en el mapeo — no
existe.

En la **entrada** también son booleanos estrictos: mandar `"1"` o `1` da
**400** `tipo_invalido`. Aceptar las formas laxas reintroduciría el mismo bug
por el lado del cliente.

### `GET /productos`

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 20 | |
| `busqueda` | texto 1–100 | — | sobre código **y** descripción |
| `activo` | `true` \| `false` | — | sin filtro muestra activos e inactivos |
| `tipo` | `articulo` \| `servicio` | — | |
| `compra` | `true` \| `false` | — | |
| `venta` | `true` \| `false` | — | |
| `inventario` | `true` \| `false` | — | |

```jsonc
// 200
{
  "items": [
    {
      "idProducto": "uuid",
      "codigo": "SRV-001",
      "descripcion": "Soporte mensual",
      "tipo": "servicio",
      "activo": true,
      "compra": false,
      "venta": true,
      "inventario": false,
      "unidadMedida": {
        "idUnidad": "uuid",
        "codigo": "mes",
        "descripcion": "Mes",
        "simbolo": "mes"
      },
      "vecesFacturado": 0,
      "fechaCreacion": "2026-12-07T02:00:00.000Z",
      "fechaActualizacion": "2026-12-07T02:00:00.000Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 20, "total": 1, "totalPaginas": 1 }
}
```

**`unidadMedida` es un objeto, no un string.** Es consecuencia de que las
unidades pasaron a ser un catálogo con FK. En el alta y la edición se manda
`idUnidadMedida` (uuid).

**`vecesFacturado`** es cuántas veces el producto aparece en un comprobante.
Sirve para avisarle al usuario antes de que cambie un código que ya salió
impreso en un documento.

### `GET /productos/:id`

El mismo objeto. **404** si no existe, **400** si el id no es un UUID.

### `POST /productos`

```jsonc
{
  "codigo": "SRV-001",              // 2-15, ^[A-Za-z0-9][A-Za-z0-9._-]*$, único
  "descripcion": "Soporte mensual", // 2-500
  "tipo": "servicio",               // default servicio
  "idUnidadMedida": "uuid",         // obligatorio, del catálogo
  "compra": false,                  // default false
  "venta": true,
  "inventario": false
}
```

**201** `{ "idProducto": "uuid" }` + header `Location`.

Dos reglas de negocio:

- **Un servicio no se stockea.** `tipo: "servicio"` con `inventario: true` da
  **400**, con el error apuntando a la casilla. También hay un `CHECK` en la
  base (`productos_servicio_inventario_chk`), así que ninguna consulta directa
  puede dejar la fila en ese estado.
- **Al menos una de las tres marcas.** Un producto que no es de compra, ni de
  venta, ni de inventario no entra en un comprobante ni en una lista de
  precios: no se puede usar en ningún lado. Da **400**. Esta regla vive solo en
  la API y no en la base, para que un futuro estado de borrador no necesite
  otra migración.

| situación | respuesta |
|---|---|
| código ya existe | **409** con el código en el `mensaje` |
| `idUnidadMedida` inexistente o dada de baja | **400** en `idUnidadMedida` |
| código fuera del patrón o de largo | **400** `formato_invalido` / `max_longitud` |
| campo no declarado | **400** `campo_no_permitido` |

### `PATCH /productos/:id`

Todos los campos del alta son opcionales, más `activo`. Al menos uno; un PATCH
vacío da **400**. Devuelve **200** con el producto completo.

**`codigo` SÍ es editable.** A diferencia del nombre de rol, acá la FK de
`detalle_comprobantes` es por `id_producto`, así que renombrar no rompe
integridad referencial. Un error de tipeo en un código es común y sin esto no
habría forma de corregirlo. El cambio queda auditado con el antes, el después
y el `vecesFacturado` del momento — mirá ese campo antes de ofrecer la
edición, porque un comprobante ya emitido puede mostrar el código viejo
impreso.

**Las dos reglas se evalúan sobre el estado resultante**, no sobre lo que vino
en el cuerpo: un PATCH que solo manda `tipo: "servicio"` sobre un producto que
ya tenía `inventario: true` también se rechaza.

**Concurrencia**: mismo mecanismo que tickets y roles. Mandá el
`fechaActualizacion` que trajo el producto; si alguien lo modificó en el medio,
**409**.

### No hay `DELETE /productos/:id`

Decisión del esquema, no un olvido:

- `detalle_comprobantes` es `ON DELETE RESTRICT`: un producto ya facturado no
  se puede borrar, y el usuario recibiría un error de base crudo.
- `productos_listas_precios` es `ON DELETE CASCADE`: borrar un producto le
  borraría **todos** sus precios históricos sin preguntar.

La baja es lógica: `PATCH { "activo": false }`.

---

## Unidades de medida

Catálogo cerrado con FK, no texto libre. Sin catálogo conviven `unidad`,
`Unidad`, `u.`, `UN` y `UNIDAD` en la misma columna y después no hay forma de
agrupar ni totalizar sin limpiar los datos a mano.

Comparten el permiso de `productos`: administrar las unidades es parte de
administrar productos.

### `GET /unidades`

Query: `soloActivas` (`true` \| `false`, default `false` — vienen todas).
Sin paginación.

```jsonc
{
  "items": [
    { "idUnidad": "uuid", "codigo": "kg", "descripcion": "Kilogramo",
      "simbolo": "kg", "orden": 50, "activo": true,
      "esDelSistema": true, "cantidadProductos": 3,
      "fechaActualizacion": "2026-12-07T02:00:00.000Z" }
  ]
}
```

Vienen 15 sembradas: `unidad`, `hora`, `dia`, `mes`, `kg`, `g`, `litro`,
`metro`, `m2`, `m3`, `km`, `caja`, `pack`, `licencia`, `usuario`.

`simbolo` es la abreviatura para mostrar junto a una cantidad ("12 kg").

### `POST /unidades` · `PATCH /unidades/:id` · `DELETE /unidades/:id`

```jsonc
{ "codigo": "tonelada",      // ^[a-z][a-z0-9_]{0,14}$, único (case-insensitive)
  "descripcion": "Tonelada", // 2-60
  "simbolo": "t",            // 1-10
  "orden": 55 }              // default 0
```

El PATCH acepta además `activo` y `fechaActualizacion` (mismo testigo de
concurrencia).

`esDelSistema` marca las 15 del seed. En ellas:

- **el código no se cambia** → **409**. Hay productos y documentos que las
  nombran, y el seed las volvería a crear con el código original en la
  próxima aplicación, con lo cual quedarían dos.
- **la descripción y el símbolo sí se editan** → 200.
- **no se borran** → **409**. Se dan de baja con `activo: false`.

`DELETE` da **409** si la unidad **la usan productos**, con la cantidad en el
mensaje: sin ese guarda, la FK `productos_unidad_fk` (RESTRICT) devolvería un
error de base crudo.

---

## Listas de precios

Permiso `precios`: `lectura` para consultar cabecera y detalle, `escritura` para
crear/editar listas y cargar/modificar/quitar renglones de productos.

### Herencia y los dos tipos de precio

Una lista creada a partir de otra (`idListaBase`) **queda relacionada con ella
de forma permanente** en dos planos:

- **Renglones de productos**: un producto sin fila propia en la hija se
  resuelve con la fila de su base (recursivo). La hija arranca vacía (no se
  copia un snapshot al crearla) y escribe una fila propia solo cuando se
  sobreescribe ese producto.
- **Valor de la unidad monetaria (`valorUm`)**: `valorUm` **NO es un factor**
  sobre los precios de la base; es el **valor de la unidad monetaria** de la
  lista (ej. `1200` si la lista cotiza en dólares a \$1.200). `null` significa
  que **hereda el `valorUm` de su base** (recursivo).

Cada renglón tiene un `tipoPrecio`:

- **`estatico`** — lleva `precio` fijo. **No lo mueve ningún cambio de
  `valorUm`**, ni en la lista ni en la base.
- **`unidad_monetaria`** — lleva `cantidadUm`. Su precio resuelto es
  `round(cantidadUm * valorUmEfectivo, 2)`, calculado en SQL. Actualizar el
  `valorUm` de la base actualiza automáticamente el precio resuelto de los
  renglones `unidad_monetaria` propios y de las hijas que heredan el `valorUm`,
  sin tocar los `estatico`.

Clasificación y productos admitidos:

- Lista de **`proveedor`** → solo acepta productos activos con `compra = true`.
- Lista de **`cliente`** → solo acepta productos activos con `venta = true`.

Consecuencias que la UI tiene que reflejar:

- la ficha muestra si `valorUm` es propio o heredado (`valorUmEfectivo` y
  `valorUmHeredadoDe`);
- cambiar `valorUm` reprecia todos los renglones `unidad_monetaria` de esta
  lista y de las hijas que heredan de ella (los `estatico` no cambian) —
  conviene advertirlo antes de guardar;
- una lista que es base de otras **no se puede dar de baja** (409).

`id_lista_base` es `ON DELETE RESTRICT`: borrar la base dejaría a las hijas sin
de dónde resolver.

### `GET /listas-precios`

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 20 | |
| `busqueda` | texto 1–100 | — | sobre código **y** descripción |
| `clasificacion` | `cliente` \| `proveedor` | — | |
| `activo` | `true` \| `false` | — | sin filtro muestra activas e inactivas |

```jsonc
// 200
{
  "items": [
    {
      "idListaPrecio": "uuid",
      "codigo": "MAY2026",
      "descripcion": "Mayorista 2026",
      "clasificacion": "cliente",       // cliente = venta, proveedor = compra
      "activo": true,
      "valorUm": null,                  // valor propio; null = hereda de la base
      "valorUmEfectivo": 1200,          // el que se usa hoy (propio o heredado)
      "valorUmHeredadoDe": { "idListaPrecio": "uuid", "codigo": "BASE" }, // o null si es propio
      "cantidadProductos": 3,           // productos con fila propia en ESTA lista
      "cantidadProductosResueltos": 12, // propios + heredados (sin duplicar)
      "cantidadHijas": 0,               // listas que derivan de esta
      "listaBase": { "idListaPrecio": "uuid", "codigo": "BASE" },  // o null
      "fechaCreacion": "2026-12-07T03:00:00.000Z",
      "fechaActualizacion": "2026-12-07T03:00:00.000Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 20, "total": 1, "totalPaginas": 1 }
}
```

`valorUm` y `valorUmEfectivo` llegan como **número** (o `null`), no como
string. **`cantidadHijas`** decide si la UI puede ofrecer la baja.

### `GET /listas-precios/:id`

Devuelve **200** con la misma forma de un ítem de `GET /listas-precios`.

### `POST /listas-precios`

```jsonc
{
  "codigo": "MAY2026",              // 2-10, ^[A-Za-z0-9][A-Za-z0-9._-]*$, único
  "descripcion": "Mayorista 2026",  // 2-60
  "clasificacion": "cliente",       // obligatorio
  "idListaBase": "uuid",            // opcional: de qué lista deriva
  "valorUm": 1200                   // opcional (o null): valor de la unidad monetaria
}
```

```jsonc
// 201 + Location
{ "idListaPrecio": "uuid" }
```

Si `idListaBase` está presente y `valorUm` se omite o es `null`, la hija hereda
el `valorUm` de su base. En una lista sin base, omitir `valorUm` la crea sin
valor de unidad monetaria (podrá llevar precios `estatico`, pero no
`unidad_monetaria` hasta que se le cargue un `valorUm`).

| situación | respuesta |
|---|---|
| código ya existe | **409** con el código en el `mensaje` |
| `idListaBase` inexistente | **400** en `idListaBase` |
| **la base es de otra clasificación** | **400** — una lista de proveedor contiene productos de compra y una de cliente productos de venta |
| la base está dada de baja | **400** |

### `PATCH /listas-precios/:id`

Campos: `descripcion`, `codigo`, `activo`, `valorUm` (número o `null`),
`fechaActualizacion`. Al menos uno; un PATCH vacío da **400**. Devuelve **200**
con la lista completa.

Mandar `"valorUm": null` en una lista derivada la hace volver a heredar el
`valorUm` de su base.

**No editables** (dan **400** `campo_no_permitido`):

- **`clasificacion`** — de ella depende qué productos puede contener la
  lista, así que cambiarla volvería incoherente el detalle ya cargado.
- **`idListaBase`** — cambiar de quién hereda reescribe en silencio todos los
  precios que la lista resuelve.

`codigo` **sí** es editable: la FK de `productos_listas_precios` es por id.

| situación | respuesta |
|---|---|
| `activo: false` con hijas | **409** con la cantidad: *«La lista "BASE" es la base de 2 listas…»* |
| `valorUm: null` cuando quedarían renglones `unidad_monetaria` sin valor efectivo (propios o de hijas dependientes) | **409** con la cantidad de renglones afectados |
| testigo de concurrencia viejo | **409** |

### No hay `DELETE /listas-precios/:id`

Dos razones del esquema:

- `productos_listas_precios` es `ON DELETE CASCADE`: borrar una lista se
  lleva **todos** sus precios sin preguntar.
- `partners.id_lista_precio` es `ON DELETE RESTRICT`: una lista asignada a un
  partner devolvería un error de base crudo.

La baja de una lista es lógica: `PATCH { "activo": false }`.

### `GET /listas-precios/:id/productos`

Devuelve el detalle **resuelto** de la lista (renglones propios + heredados de
la cadena de bases, con `precioResuelto` ya calculado en SQL).

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–200 | 50 | |
| `busqueda` | texto 1–100 | — | sobre código **y** descripción del producto |
| `tipoPrecio` | `estatico` \| `unidad_monetaria` | — | |
| `soloPropios` | `true` \| `false` | — | `true` oculta heredados |

```jsonc
// 200
{
  "lista": {
    "idListaPrecio": "uuid",
    "codigo": "MAY2026",
    "descripcion": "Mayorista 2026",
    "clasificacion": "cliente",
    "activo": true,
    "valorUm": null,
    "valorUmEfectivo": 1200,
    "valorUmHeredadoDe": { "idListaPrecio": "uuid", "codigo": "BASE" },
    "listaBase": { "idListaPrecio": "uuid", "codigo": "BASE" }
  },
  "items": [
    {
      "idProducto": "uuid",
      "codigo": "ART-001",
      "descripcion": "Servicio de soporte",
      "productoActivo": true,
      "unidadMedida": { "idUnidad": "uuid", "codigo": "HS", "descripcion": "Hora", "simbolo": "h" },
      "tipoPrecio": "unidad_monetaria",  // o "estatico"
      "precio": null,                    // número si estatico; null si unidad_monetaria
      "cantidadUm": 2.5,                 // número si unidad_monetaria; null si estatico
      "precioResuelto": 3000,            // round(cantidadUm * valorUmEfectivo, 2) o precio
      "heredado": true,                  // false = fila propia de esta lista
      "listaOrigen": { "idListaPrecio": "uuid", "codigo": "BASE" },
      "fechaActualizacion": "2026-12-09T20:00:00.000Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 50, "total": 1, "totalPaginas": 1 }
}
```

### `PUT /listas-precios/:id/productos/:idProducto`

Alta o reemplazo del precio **propio** de un producto en la lista (si venía
heredado, queda sobreescrito). Unión discriminada por `tipoPrecio`:

```jsonc
// Estático (hasta 2 decimales, >= 0)
{ "tipoPrecio": "estatico", "precio": 15000 }

// Por unidad monetaria (hasta 4 decimales, >= 0)
{ "tipoPrecio": "unidad_monetaria", "cantidadUm": 12.5 }
```

Devuelve **200** con el renglón resuelto (`RenglonLista`).

| situación | respuesta |
|---|---|
| lista inexistente | **404** |
| lista dada de baja | **409** |
| producto inexistente, dado de baja, o no coincide con la clasificación (`compra` para proveedor, `venta` para cliente) | **400** en `idProducto` |
| `tipoPrecio: "unidad_monetaria"` y la lista no resuelve `valorUmEfectivo` | **400** en `valorUm` |
| mandar `cantidadUm` con `estatico` o `precio` con `unidad_monetaria` | **400** `campo_no_permitido` |

### `POST /listas-precios/:id/productos`

Alta masiva ("traer artículos") todo-o-nada de 1 a 200 productos:

```jsonc
{
  "items": [
    { "idProducto": "uuid-1", "tipoPrecio": "estatico", "precio": 5000 },
    { "idProducto": "uuid-2", "tipoPrecio": "unidad_monetaria", "cantidadUm": 3.25 }
  ]
}
```

Devuelve **200**: `{ "guardados": 2, "items": [ /* renglones resueltos */ ] }`.
Aplica las mismas validaciones que el `PUT`, reportando todos los problemas con
ruta `items.<indice>.idProducto` (incluyendo productos duplicados en la tanda).

### `DELETE /listas-precios/:id/productos/:idProducto`

Elimina la fila **propia** del producto en la lista.

- Si la base tiene fila para ese producto, la lista **vuelve a heredarla** y la
  respuesta devuelve `{ "renglon": { ... /* renglón heredado */ } }`.
- Si ninguna base tiene fila para ese producto, devuelve `{ "renglon": null }`.
- Si la lista no tiene fila propia para ese producto (ya sea porque no existe o
  porque solo lo hereda de una base), devuelve **404**.
- Si la lista está dada de baja, devuelve **409**.

---

## Comprobantes

Permiso `comprobantes`: `lectura` para los dos GET, `escritura` para el POST
y el PATCH. Alcance resuelto en el SQL, igual que tickets y partners: un
`usuario_cliente` ve los comprobantes de su organización y nada más, y pedir
el uuid de otro da **404**, no 403 — un 403 confirmaría que ese uuid existe.

```
GET   /comprobantes       listado paginado con filtros
GET   /comprobantes/:id   detalle con renglones
POST  /comprobantes       alta de cabecera y renglones en una llamada
PATCH /comprobantes/:id   solo para vincular o desvincular el PDF
```

**Hoy ningún rol del seed le da este módulo a un `usuario_cliente`.** Sólo
`administrador` y `administrativo` lo tienen, así que un usuario de cliente
recibe **403** `NO_AUTORIZADO` en las cuatro rutas, antes de que el alcance
entre en juego. El filtro de alcance está implementado y probado; lo que
falta es la decisión de si ese rol debe ver sus propios comprobantes.
Mientras no se otorgue, no hay pantalla de comprobantes para un usuario de
cliente.

### Las formas que no son negociables

**`puntoVenta` y `numero` son cadenas.** En la base son `varchar` con un CHECK
de sólo dígitos, y los ceros de adelante son parte del número impreso:
`"00000042"` pasado por `Number()` vuelve como `42`. Mismo criterio que
`tickets.numero`.

**Se normalizan al entrar.** El POST acepta `"7"` y `"99"` y guarda `"00007"`
y `"00000099"`. No es cosmético: `comprobantes_numeracion_uq` es sobre el
texto guardado, así que sin normalizar `"42"` y `"00000042"` serían dos
facturas para la base y la misma para quien la carga. Lo que se lee después
es siempre la forma de 5 y 8 dígitos.

**Todos los importes son números**, no cadenas: en la cabecera `totalSinIva`,
`totalIva`, `porcentajeDto` y `total`; en el renglón `cantidad`,
`importeLista`, `porcentajeDto`, `neto`, `porcentajeIva` y `totalIva`. Mismo
tratamiento que `valorUm` en listas de precios.

**`idPartner`, no `idCliente`.** `GET /partners` llama `idCliente` al mismo
uuid porque es lo que espera `POST /tickets`. Acá no: un comprobante puede
ser de un proveedor —una `OP`— y llamarlo «cliente» sería falso la mitad de
las veces. Es el mismo uuid.

### `etiqueta`

Viene armada en el listado, en el detalle y en la respuesta del POST, con el
formato que ya devolvía `GET /archivos`:

```
<tipo> <letra> <punto de venta a 5 dígitos>-<número a 8 dígitos>
      →  "FC A 00001-00000042"
```

La expresión SQL está escrita una sola vez (`sqlEtiquetaComprobante`) y la
usan este módulo y el explorador de archivos. Tenerla escrita dos veces es
cómo se termina con dos formatos distintos en dos pantallas.

### `GET /comprobantes`

| param | tipo | default | notas |
|---|---|---|---|
| `pagina` | entero ≥ 1 | 1 | |
| `porPagina` | entero 1–100 | 20 | |
| `busqueda` | texto 1–100 | — | sobre `numero` **y** la razón social del partner |
| `tipo` | el enum `tipo_comprobante` | — | |
| `letra` | el enum `letra_comprobante` | — | |
| `puntoVenta` | 1–5 dígitos | — | se normaliza: `20` encuentra `"00020"` |
| `idPartner` | uuid | — | |
| `desde` / `hasta` | `AAAA-MM-DD` | — | sobre `fecha_emision`, **`hasta` inclusivo** |
| `conArchivo` | `true` \| `false` | — | `false` trae los que todavía no tienen PDF |

`desde`/`hasta` van sobre `fecha_emision` y no sobre `fecha_creacion`: quien
busca «las facturas de noviembre» quiere las emitidas en noviembre, no las
cargadas en noviembre. `comprobantes_partner_idx` ya es
`(id_partner, fecha_emision DESC)`, así que el filtro más usado sale del
índice. `desde` posterior a `hasta` da **400**.

```jsonc
// 200
{
  "items": [
    {
      "idComprobante": "uuid",
      "tipo": "FC",
      "tipoDescripcion": "Factura",   // de la configuracion; el texto lo decide ella
      "letra": "A",
      "puntoVenta": "00001",
      "numero": "00000042",
      "etiqueta": "FC A 00001-00000042",
      "partner": { "idPartner": "uuid", "nombre": "ACME Prueba S.A.", "codigo": "ACMEP" },
      "fechaEmision": "2026-12-05",
      "totalSinIva": 1000.00,
      "totalIva": 210.00,
      "porcentajeDto": 0,
      "total": 1210.00,
      "cantidadRenglones": 3,
      "archivo": {
        "idArchivo": "uuid",
        "nombre": "factura-acme-42.pdf",
        "mimeType": "application/pdf",
        "tamanoBytes": 48213
      },
      "fechaCreacion": "2026-12-05T14:02:11.719Z",
      "fechaActualizacion": "2026-12-05T14:02:11.719Z"
    }
  ],
  "paginacion": { "pagina": 1, "porPagina": 20, "total": 1, "totalPaginas": 1 }
}
```

`archivo` es `null` mientras no se haya subido el PDF. `mimeType` y
`tamanoBytes` pueden ser `null`: las columnas lo admiten.

**`tipoDescripcion` viene en el listado, en el detalle y nada mas que para
mostrar.** Es `tipos_comprobantes.descripcion`, y el criterio es el mismo que
`estadoDescripcion` en tickets: el **codigo** decide el aspecto —los colores,
los iconos, las agrupaciones— porque es estable; la **descripcion** decide el
texto porque se mantiene en la configuracion. Un cliente que arme el texto por
su cuenta se desincroniza en cuanto alguien renombra un tipo, y un cliente que
pida la configuracion en cada pantalla para pintar una etiqueta hace nueve
filas de trabajo para nada.

Si a un tipo le faltara su fila de configuracion, `tipoDescripcion` cae al
codigo (`"FC"`): el comprobante sigue apareciendo en el listado en vez de
desaparecer, que es lo que haria un JOIN estricto.

Orden: `fecha_emision DESC`, a igual fecha `fecha_creacion DESC`, y a igual
instante `id_comprobante DESC`. El tercer criterio no es decorativo:
`fecha_creacion` toma su valor de `now()`, que es el instante de la
**transacción**, así que dos comprobantes cargados en el mismo lote comparten
`fecha_creacion` al microsegundo y sin un desempate final la paginación puede
repetir o saltear filas.

**`cantidadRenglones`, no los renglones.** Una factura de 200 renglones en un
listado de 20 comprobantes son 4000 filas que nadie mira. El conteo sí viene:
una cabecera sin renglones es un error de carga y hay que poder verlo desde
el listado.

### `GET /comprobantes/:id`

Lo mismo que un item del listado, más `renglones[]`:

```jsonc
// 200
{
  "idComprobante": "uuid",
  // ... todos los campos del listado, `tipoDescripcion` incluido ...
  "renglones": [
    {
      "idDetalleComprobante": "uuid",
      "producto": {
        "idProducto": "uuid",
        "codigo": "SRV-001",
        "descripcion": "Hora de soporte",
        "simboloUnidad": "h"
      },
      "cantidad": 4,
      "importeLista": 1000.00,   // antes del descuento de línea
      "porcentajeDto": 10,       // descuento de línea, 0-100
      "neto": 900.00,            // después del descuento de línea
      "porcentajeIva": 21,
      "totalIva": 189.00         // sobre `neto`; informativo, ver más abajo
    }
  ]
}
```

- **404** si no existe o si está fuera del alcance del usuario.
- **400** `uuid_invalido` si el `id` no es un UUID.
- `simboloUnidad` es `unidades_medida.simbolo` del producto, para leer «4 h» y
  no «4». Viaja plano porque es lo único que se muestra.

**El renglón no tiene precio unitario, y eso es del esquema.**
`detalle_comprobantes` guarda `cantidad` e `importe_lista`, que es el importe
del renglón **entero**. El unitario se deriva dividiendo. Guardar las dos
cosas deja dos verdades en cuanto hay un redondeo.

**Se llama `importeLista` y no `totalSinIva` por una razón concreta.** El
`totalSinIva` de la **cabecera** significa «neto de todos los descuentos»,
mientras que el del renglón significaría «bruto antes del descuento»: el mismo
nombre con significados opuestos en los dos niveles que cualquiera va a sumar
uno contra otro. Con descuentos en cero no se nota, y con el primer descuento
cargado da una diferencia que parece un error de la API.

**El orden de los renglones es estable pero no es el orden de carga.** Es
`ORDER BY id_detalle_comprobante`, y ese id es un uuid aleatorio: dos lecturas
de la misma factura los devuelven siempre igual, pero no necesariamente como
se cargaron. `detalle_comprobantes` no tiene columna de orden y no se agregó
una por iniciativa propia; si el orden de carga importa en pantalla, hace
falta una columna `orden` y una migración. Está en *Pendientes*.

### `POST /comprobantes`

Cabecera y renglones en **una** llamada, en una transacción.

```jsonc
{
  "idPartner": "uuid",
  "tipo": "FC",                 // enum tipo_comprobante
  "letra": "A",                 // enum letra_comprobante
  "puntoVenta": "00001",        // 1-5 dígitos, se normaliza a 5
  "numero": "00000042",         // 1-8 dígitos, se normaliza a 8.
                                // Se puede omitir SOLO si tipo es PPTO
  "fechaEmision": "2026-12-05", // opcional; sin él, CURRENT_DATE
  "porcentajeDto": 0,           // opcional, 0-100; default 0.
                                // Descuento de CABECERA: baja el importe
  "idArchivo": "uuid",          // opcional: el PDF, ya subido con POST /archivos
  "renglones": [
    {
      "idProducto": "uuid",
      "cantidad": 4,
      "importeLista": 1000.00,  // importe del renglón entero, antes del descuento
      "porcentajeDto": 10,      // opcional, 0-100; default 0. Descuento de LÍNEA
      "porcentajeIva": 21
    }
  ]
}
```

Del renglón no se reciben `neto` ni `totalIva`: son columnas generadas. De la
cabecera no se reciben los totales.

**Los números del cuerpo tienen que ser números JSON, no cadenas.** Antes el
esquema los pasaba por `Number()` y eso aceptaba cosas que no debía: un
`"importeLista": null` entraba como un renglón de **cero pesos** en vez de dar
400. Ahora `null`, una cadena o un ausente dan 400 (`tipo_invalido` los dos
primeros, `requerido` el tercero). Los filtros de query siguen aceptando texto,
porque ahí todo llega como texto.

```jsonc
// 201 + Location: /api/v1/comprobantes/<id>
{ "idComprobante": "uuid", "etiqueta": "FC A 00001-00000042" }
```

**Una sola llamada.** Una cabecera sin renglones no significa nada: sus
totales se calculan de ellos. Dos llamadas dejarían comprobantes en cero cada
vez que la segunda falla, y alguien tendría que limpiarlos a mano.

**Los totales de la cabecera no se mandan: los suma el backend.** Mandarlos
da **400** `campo_no_permitido`. Si llegaran y la suma no coincidiera con los
renglones, habría dos verdades sobre cuánto sale el comprobante.

La suma se hace **en SQL, sobre `numeric`**, repitiendo exactamente la
aritmética de las columnas generadas: se redondea el neto de cada renglón a
dos decimales, se calcula su IVA con `round(neto * iva / 100, 2)` y recién
después se suman. Hecha en coma flotante, la misma cuenta puede dar un
centésimo de diferencia contra `sum(detalle.total_iva)` y entonces la cabecera
y el detalle de la misma factura no cierran. Un renglón de `33.33` al `10,5 %`
da `3.50` en los dos lados.

Recién creado, `fechaCreacion` y `fechaActualizacion` son iguales.

| situación | respuesta |
|---|---|
| `(tipo, letra, puntoVenta, numero)` ya existe | **409**, con la etiqueta en el `mensaje` |
| `numero` omitido y `tipo` no es `PPTO` | **400** `requerido` en `numero` |
| la serie llegó a `99999999` | **409**, nombrando la serie agotada |
| `idPartner` inexistente o fuera de alcance | **400** `invalido` en `idPartner` |
| `idProducto` inexistente | **400** `invalido` en `renglones.<i>.idProducto` |
| `renglones` ausente | **400** `requerido` |
| `renglones: []` | **400** `min_valor` con `minimo: 1` |
| más de 500 renglones | **400** `max_valor` |
| `cantidad` ≤ 0 | **400** `min_valor` (CHECK `dc_cantidad_chk`) |
| `porcentajeIva` fuera de 0–100 | **400** `min_valor` / `max_valor` |
| `porcentajeDto` de la cabecera fuera de 0–100 | **400** (CHECK `comprobantes_dto_chk`) |
| `porcentajeDto` de un renglón fuera de 0–100 | **400** en `renglones.<i>.porcentajeDto` (CHECK `dc_porcentaje_dto_chk`) |
| un importe que llega como `null` o cadena | **400** `tipo_invalido` |
| `puntoVenta` o `numero` con algo que no sea dígito | **400** `formato_invalido` |
| `fechaEmision` que no sea `AAAA-MM-DD` | **400** `formato_invalido` |
| `idArchivo` inexistente, o ya vinculado a otro comprobante | **400** `invalido` en `idArchivo` |

Los errores de renglón vienen con la **ruta indexada**
(`renglones.0.cantidad`, `renglones.1.idProducto`). Sin el índice, en una
factura de veinte renglones el panel sabe que algo está mal y no sabe dónde
pintarlo.

Un aviso para quien haya escrito código contra la versión anterior: **el
índice `0` se estaba perdiendo** en los errores de campo no permitido, en
todos los módulos con arrays. El armado de la ruta descartaba los segmentos
*falsy* y `0` lo es, así que un campo de más en el primer renglón salía como
`renglones.totalSinIva`. Corregido: ahora dice `renglones.0.totalSinIva`.

Ojo con `renglones: []`: da `min_valor` con `minimo: 1`, no `requerido`. Un
array vacío no es un campo ausente, y el mapeo de códigos es el mismo que
usan los otros ocho módulos. `requerido` queda para cuando `renglones` no
viene.

El 409 se verifica antes del INSERT **y** se vuelve a traducir si el índice
único salta: entre el SELECT y el INSERT otra sesión puede cargar el mismo
número, y `comprobantes_numeracion_uq` es la garantía real. Los dos caminos
dan el mismo 409 con la misma etiqueta en el mensaje.

La numeración es única por `(tipo, letra, puntoVenta, numero)`, no por número
suelto: `FC B 00007-00000099` y `NC B 00007-00000099` son dos comprobantes
distintos y los dos se aceptan.

**La letra no se valida contra el tipo ni contra la condición de IVA del
partner.** La base tiene los dos enums por separado, sin CHECK cruzado. Es la
misma deuda que partner ↔ lista de precios, y conviene cerrarla con una tabla
de combinaciones válidas, no con condicionales desperdigados.

#### La numeración de `PPTO` la asigna el servidor

`numero` **se puede omitir en los tipos cuya configuración tiene
`loNumeraElSistema` en `true`** — de fábrica, sólo `PPTO`. En ese caso el
servidor lo asigna dentro de la transacción del alta y la respuesta devuelve
`etiqueta` con el número que tocó. No hace falta pedirlo antes.

Qué tipos entran en esa categoría **ya no es una constante del código**: se
edita en `PATCH /configuracion/comprobantes/tipos/:tipo`. La constante
`TIPOS_QUE_NUMERA_EL_SISTEMA` se eliminó en la migración 007; tenerla al lado
de la tabla era la forma segura de que alguien cambie la configuración, el
panel deje de pedir el número y el servidor siga exigiéndolo.

**Donde el flag está en `false`, el número sigue siendo obligatorio**
(**400** `requerido`). El criterio con el que se sembró: un presupuesto lo
*emite* este sistema, así que el número es suyo; una factura, una nota, un
recibo o una orden de pago son documentos que ya existen y el alta los
transcribe, e inventarles el número sería registrar algo distinto de lo que el
cliente tiene en la mano. Pero es un default, no una ley: si la emisión pasa a
ser propia, se enciende el flag y listo.

Si el alta manda un `numero` explícito, se respeta, también para `PPTO`, y la
serie sigue después desde ahí.

**Por qué esto no se puede resolver desde el cliente.** Pedir «el último más
uno» y después guardar deja una ventana entre las dos llamadas: dos personas
que abren el alta a la vez reciben el mismo número y la segunda choca. La
única versión sin carrera es asignar el número en la misma transacción que
inserta, y eso sólo puede pasar acá.

**De dónde sale el número.** De
`series_comprobantes.proximo_numero` (ver *Configuración de comprobantes*),
que la usuaria puede fijar. La serie se crea sola en su primera alta,
arrancando en 1.

Hasta la migración 007 el número salía de `max(numero) + 1` y hacía falta un
lock de aviso para evitar el fantasma; con la serie materializada alcanza el
lock de la fila que el `UPDATE` ya toma. El detalle está en *Cómo cambió la
asignación de números por dentro*.

Las dos propiedades que importan se conservan: 25 altas simultáneas de la
misma serie dan 25 números distintos y contiguos, y **un alta que falla no
consume el número**. Y si algo se insertara por fuera de la API en el instante
exacto, `comprobantes_numeracion_uq` sigue siendo la garantía de último
recurso, con el mismo 409.

**No hay `GET /comprobantes/siguiente-numero`,** a propósito. Un número
propuesto que no es una reserva es exactamente la carrera que esto viene a
eliminar: el formulario puede decir «lo asigna el servidor» y mostrar el
número recién cuando el alta responde. Un endpoint así sólo tendría sentido si
reservara, y reservar números para formularios que pueden abandonarse abre
huecos en la serie.

**El producto tampoco se valida contra `venta` / `compra`.** Para saber cuál
de las dos marcas exigir hay que saber si el comprobante es de venta o de
compra, y eso **no está guardado en ninguna columna** (ver *Pendientes*). Hoy
sólo se valida que el producto exista.

### `PATCH /comprobantes/:id`

Un solo campo: `idArchivo`.

```jsonc
{ "idArchivo": "uuid", "fechaActualizacion": "2026-12-05T14:02:11.719Z" }
```

- `idArchivo: null` **desvincula** sin borrar el archivo: la FK es
  `ON DELETE SET NULL` y el archivo sigue en el explorador.
- `idArchivo` es **obligatorio** en el cuerpo; omitirlo da **400**
  `requerido`.
- Devuelve **200** con el comprobante completo, renglones incluidos, igual
  que el PATCH de listas de precios.
- `fechaActualizacion` es el testigo de concurrencia, con **409** si llega
  viejo. Mismo mecanismo que los otros módulos; si no se manda, no se
  controla.
- Mandar el `idArchivo` que ya tiene no es un error.
- Un `idArchivo` que ya cuelga de **otro** comprobante da **400**.
  `comprobantes.id_archivo` no es único en la base, así que esto se impide
  acá: sin el control, dos facturas distintas mostrarían el mismo PDF.
- Cualquier otro campo: **400** `campo_no_permitido`.

Existe para dos casos reales: el PDF llegó después de cargar los datos, o se
subió el equivocado.

### Lo que a propósito no se puede hacer

**No hay `DELETE /comprobantes/:id`.** `detalle_comprobantes` cuelga con
`ON DELETE CASCADE`, así que borrar la cabecera se lleva los renglones sin
preguntar. Y un comprobante es el registro de algo que ya pasó: si se emitió
mal, lo que corrige la plata emitida es otro comprobante. Para eso existen
`NC`, `NCE` y `ND` en el enum.

**No hay baja lógica tampoco.** `comprobantes` no tiene columna `activo`, a
diferencia de partners, productos y listas de precios, y no se agregó: un
comprobante dado de baja es exactamente lo que una nota de crédito expresa
bien y una bandera expresa mal.

**No se editan el tipo, la letra, la numeración, el partner, la fecha ni los
renglones.** Un comprobante emitido es un documento, no una fila que se
corrige; si se pudiera editar, el PDF adjunto y los datos dejarían de decir
lo mismo y no habría forma de saber cuál de los dos vale.

La consecuencia honesta: **un comprobante cargado con un error de tipeo queda
así**. Con `NC`/`ND` se arregla el importe, pero no un número de factura mal
escrito, y hoy la única salida es un UPDATE a mano en la base. Si en
producción pasa seguido, el camino no es abrir el PATCH: es un `DELETE`
restringido a comprobantes creados hace menos de N minutos y sin archivo
vinculado, auditado. No se escribe antes de que haga falta.

### Los descuentos: cómo se calculan los totales

Hay **dos** descuentos y los dos **bajan el importe de verdad**. Decisión de
negocio tomada por la usuaria eligiendo entre «que baje el importe» y «sólo
registrado» (migración 006). Esto cierra la pregunta que este contrato tenía
abierta: `comprobantes.porcentaje_dto` ya no es informativo.

- **`porcentajeDto` del renglón** — descuento de línea, sobre `importeLista`.
- **`porcentajeDto` de la cabecera** — se aplica **después**, sobre la suma de
  los netos de renglón, prorrateado por alícuota de IVA.

#### El orden exacto de los redondeos

Importa al centavo, y el panel lo reproduce para la vista previa del alta, así
que es parte del contrato y no un detalle de implementación:

```
1. neto del renglón      round(importeLista * (100 - dtoLínea) / 100, 2)
2. neto por alícuota     suma EXACTA de los netos de esa alícuota (sin redondear)
3. base de la alícuota   round(netoAlícuota * (100 - dtoCabecera) / 100, 2)
4. IVA de la alícuota    round(baseAlícuota * alícuota / 100, 2)
5. cabecera              totalSinIva = Σ bases    totalIva = Σ IVA
```

Toda la aritmética se hace en SQL sobre `numeric`, nunca en coma flotante.

**Por qué el descuento de cabecera se prorratea por alícuota** y no sobre el
total: si una factura tiene renglones al 21 % y al 10,5 %, el descuento tiene
que bajar las dos bases en proporción. Aplicado sobre el total, el IVA dejaría
de corresponder a su base imponible, que es justamente lo que un comprobante
tiene que poder demostrar.

#### No sumes el `totalIva` de los renglones

`detalle_comprobantes.total_iva` existe y se devuelve, pero es **informativo**.
El IVA que vale es el de la cabecera. Hay **dos** motivos, y el segundo es
mucho más grande que el primero.

**1. Redondeo**, que aparece incluso con `dtoCabecera` en cero, porque
`round(a + b) ≠ round(a) + round(b)`. Dos renglones de `0.03` al 21 %:

| | |
|---|---|
| por renglón | `round(0.03 × 0.21, 2)` = `0.01` cada uno → suma **0.02** |
| por alícuota | `round(0.06 × 0.21, 2)` = **0.01** |

**2. El IVA del renglón se calcula antes del descuento de cabecera**, porque
es una columna generada y la base sólo conoce su propia fila. Cuando hay
descuento de cabecera, la diferencia no es un centavo: es **proporcional al
descuento**. Con tres renglones de netos 900 y 500 al 21 % y 33,33 al 10,5 %,
y `dtoCabecera` de 10 %:

| | |
|---|---|
| suma de los `totalIva` de renglón | `189.00 + 105.00 + 3.50` = **297.50** |
| `totalIva` de la cabecera | **267.75** |

Casi treinta pesos, y la relación entre los dos es justamente el descuento:
`297.50 × 0.90 = 267.75`.

La cabecera es la que manda, y es el criterio fiscal: una base imponible y un
IVA por alícuota. Para reproducir los totales hay que **agrupar por alícuota**
siguiendo los cinco pasos de arriba; hecho así, el cliente llega al mismo
centavo que el servidor. Verificado con descuentos encadenados, varias
alícuotas y `dtoCabecera` de 0, 10, 33,33 y 100.

**Si el renglón se imprime en un documento que se entrega, no pongas el
importe con IVA por renglón.** Una columna que no suma el total impreso es
peor que una columna menos: en el papel conviene neto y alícuota por renglón,
y el IVA una sola vez abajo, sobre las bases ya descontadas.

#### `comprobantes.total` no cambió, y ahora es correcta

Sigue siendo la columna generada `total_sin_iva + total_iva`. Con los dos
descuentos ya aplicados dentro de `total_sin_iva`, pasa a ser correcta sin
migrarla: **lo que estaba incompleto no era la columna sino la suma que la
alimentaba**.

Y como todas las filas que existían quedaron con `porcentaje_dto = 0`, **ningún
comprobante ya cargado cambió de valor**.

---

## Configuración de comprobantes

Permiso `comprobantes`: `lectura` para los dos GET, `escritura` para los dos
PATCH. Namespace propio porque la sección va a crecer con otros módulos, pero
el permiso es el del módulo que se configura — configurar comprobantes es
administrar comprobantes, mismo criterio que roles, que los gobierna
`usuarios`. Sin alcance por partner: es configuración del sistema.

```
GET   /configuracion/comprobantes/tipos        los nueve tipos y su comportamiento
PATCH /configuracion/comprobantes/tipos/:tipo  edita lo que es preferencia
GET   /configuracion/comprobantes/series       las series de numeración
PATCH /configuracion/comprobantes/series/:id   próximo número y alta/baja
```

### `GET /configuracion/comprobantes/tipos`

Una fila por valor del enum `tipo_comprobante`, las nueve, por `orden`.

```jsonc
// 200
{
  "items": [
    {
      "tipo": "PPTO",
      "descripcion": "Presupuesto",
      "orden": 10,
      "activo": true,
      "letraPorOmision": "X",       // null = sin propuesta
      "letraFija": true,
      "puntoVentaPorOmision": "00000",
      "porcentajeIvaPorOmision": 21,
      "loNumeraElSistema": true,
      "signo": "neutro",            // suma | resta | neutro
      "fechaActualizacion": "2026-12-09T18:00:00.000Z"
    }
  ]
}
```

Los nueve nombres están **confirmados por la usuaria** (migración 009):
Presupuesto, Remito, Factura, Factura de crédito electrónica, Nota de crédito,
Nota de crédito electrónica, Nota de débito, Recibo y Orden de pago. `FCE` y
`NCE` son el régimen de **Factura de Crédito Electrónica MiPyME** (ley 27440),
**no** comprobantes de exportación: la `E` del enum de *letras* es
Exportación, pero la de estos dos *tipos* es Electrónica, y una no implica la
otra. La 007 los había sembrado mal.

El resto de los valores sembrados son los que el panel tenía hardcodeados:
`PPTO` con letra `X` fija, punto de venta `00000`, numerado por el sistema y
signo neutro; `FC` con letra `C` **no** fija y signo suma; el resto sin letra ni
punto de venta por omisión, IVA 21, transcritos, y signo suma para `FCE`,
`ND` y `RC`, resta para `NC`, `NCE` y `OP`.

`R` (Remito) quedó en **`neutro`** junto con el presupuesto (migración 008;
la 007 lo había sembrado en `suma`, que estaba mal). Un remito documenta el
movimiento de mercadería, no una deuda: lo que crea la cuenta a cobrar es la
factura. Si el remito sumara al saldo y después la factura de esa misma
mercadería también sumara, el saldo del partner **contaría la entrega dos
veces**.

`puntoVentaPorOmision` se normaliza a 5 dígitos como en el alta: mandar `3`
guarda `"00003"`.

### `PATCH /configuracion/comprobantes/tipos/:tipo`

Editable: `descripcion`, `activo`, `letraPorOmision`, `letraFija`,
`puntoVentaPorOmision`, `porcentajeIvaPorOmision`, `loNumeraElSistema`. Más
`fechaActualizacion` como testigo de concurrencia, con **409** si llega viejo.
Devuelve **200** con el tipo completo.

Los tres campos anulables distinguen «no lo mandes» (no se toca) de `null`
(se borra la propuesta).

**`orden` y `signo` son de sólo lectura** (**400** `campo_no_permitido`), y
el `signo` sobre todo: que una nota de crédito reste no es algo que se
configure, y dejarlo editable invita a romper el saldo del partner desde una
pantalla de preferencias.

**`descripcion` sí es editable, y lo es por experiencia.** Empezó de sólo
lectura, como dato del tipo. Resultó que de los nueve nombres que sembró la
migración 007 **cuatro estaban mal** —los habíamos inferido entre el backend y
el panel, sin preguntar— y corregirlos costó una pregunta a la usuaria y dos
migraciones (008 y 009). Editable, el próximo nombre equivocado se arregla en
la pantalla y lo que se imprime se arregla solo.

Mínimo 2 caracteres y máximo 60, con `trim` antes de medir. El mínimo importa:
el `coalesce` al código del listado cubre la fila ausente, **no** una
descripción vacía guardada a propósito, y eso dejaría el listado con etiquetas
en blanco. `null` da **400** `tipo_invalido`: el nombre no se puede borrar,
sólo cambiar.

| situación | respuesta |
|---|---|
| `tipo` fuera del enum | **400** `valor_no_permitido` |
| cuerpo sin ningún campo editable | **400** |
| quedaría `letraFija: true` sin letra | **400** `invalido` en `letraFija` |
| `descripcion` de menos de 2 o más de 60 caracteres (ya con trim) | **400** |
| `descripcion: null` | **400** `tipo_invalido` |
| `porcentajeIvaPorOmision` fuera de 0–100 | **400** |
| `puntoVentaPorOmision` con algo que no sea dígito | **400** `formato_invalido` |
| testigo viejo | **409** |

La regla de `letraFija` se evalúa sobre el **estado resultante**, no sobre lo
que llega: borrar la letra de un tipo que la tenía fija da 400 salvo que la
misma llamada apague también la bandera. Una letra fija sin letra no significa
nada y el alta no sabría qué hacer con ella.

### La configuración manda sobre el alta

Tres efectos sobre `POST /comprobantes`, y conviene tenerlos presentes porque
cambian el comportamiento del alta sin tocar código:

**`loNumeraElSistema` reemplazó a la constante del backend.** Era
`TIPOS_QUE_NUMERA_EL_SISTEMA = ['PPTO']` y **se eliminó**. Si el flag está en
`false` para un tipo, omitir `numero` da **400** `requerido`; si está en
`true`, el servidor lo asigna. Encenderlo en `FC` hace que las facturas se
numeren solas, y apagarlo en `PPTO` hace que vuelvan a pedir el número.

**`letraFija` se hace valer del lado del servidor.** Si la configuración dice
que la letra de un tipo es fija, un alta con otra letra da **400**
`valor_no_permitido` en `letra`, con la letra admitida en `opciones`. Una
bandera que el servidor no mira la sostiene sólo el formulario, y el día que
alguien postee a mano entra cualquier cosa. Esto cierra, para este caso, el
agujero de que la `X` de los presupuestos dependiera del panel.

**Un tipo con `activo: false` no se puede usar**: el alta da **400**
`invalido` en `tipo`.

Lo que la configuración **no** hace es completar valores en el alta.
`letraPorOmision`, `puntoVentaPorOmision` y `porcentajeIvaPorOmision` son
propuestas para el **formulario**: `POST /comprobantes` sigue exigiendo
`letra` y `puntoVenta`, y el IVA sigue viniendo por renglón. Si el servidor
también los completara habría dos lugares decidiendo lo mismo.

### `GET /configuracion/comprobantes/series`

Una fila por `(tipo, letra, punto de venta)`.

```jsonc
// 200
{
  "items": [
    {
      "idSerie": "uuid",
      "tipo": "FC",
      "tipoDescripcion": "Factura",  // de la configuracion, igual que en comprobantes
      "letra": "A",
      "puntoVenta": "00001",
      "proximoNumero": 43,          // número; se va a asignar en la próxima alta
      "activa": true,
      "ultimoNumero": "00000042",   // CADENA con ceros, o null si está vacía
      "cantidadComprobantes": 1,
      "fechaCreacion": "2026-12-09T18:00:00.000Z",
      "fechaActualizacion": "2026-12-09T18:00:00.000Z"
    }
  ]
}
```

`proximoNumero` es un **número** porque es un contador con el que se hace
aritmética; `ultimoNumero` es una **cadena** porque es un número de
comprobante impreso, con sus ceros, igual que `numero` en el resto del
módulo. No es una inconsistencia: son dos cosas distintas.

`ultimoNumero` y `cantidadComprobantes` salen de `comprobantes`, no de la
serie: son hechos sobre lo ya emitido.

`tipoDescripcion` viene por la misma razón que en el listado de comprobantes y
en el explorador: la serie se identifica por `(tipo, letra, puntoVenta)`, que
son tres códigos, y sin el nombre la pantalla sólo puede mostrar `PPTO`.
También viene en la respuesta del PATCH.

**Las series se crean solas** en la primera alta de esa combinación,
arrancando en 1. Nadie tiene que «abrir» una serie antes de facturar, y por
eso no hay `POST`. Tampoco hay `DELETE`: borrar una serie que ya emitió
dejaría su numeración sin memoria. Para dejar de usarla,
`PATCH { "activa": false }`.

### `PATCH /configuracion/comprobantes/series/:id`

Editable: `proximoNumero` y `activa`, más `fechaActualizacion` como testigo.

Existe por un caso concreto que la usuaria pidió: **«mis facturas C arrancan
en 1500 porque vengo de otro sistema»**, y abrir un punto de venta nuevo en un
número que no sea el 1.

| situación | respuesta |
|---|---|
| `proximoNumero` ≤ el último número ya emitido en esa serie | **409**, nombrando ese número |
| `proximoNumero` > `99999999` o < 1 | **400** |
| serie inexistente | **404** |
| testigo viejo | **409** |

El **409** y no 400 para el primero: el valor está bien formado y en rango, y
lo que falla es contra el estado de lo ya emitido. No es un dato inválido, es
un conflicto con lo que ya salió impreso.

La regla es contra el **último emitido**, no contra el `proximoNumero`
actual. Así que bajarlo de 15000 a 1500 **está permitido** si no se emitió
nada en el medio, que es exactamente el caso de quien se equivocó al tipear.

**Una serie con `activa: false` no asigna números**: el alta automática da
**409** diciendo que está desactivada. No bloquea un alta con número
explícito, que es la persona transcribiendo un documento que ya existe.

### Las dos formas de numerar no se pisan

Un alta con `numero` explícito **adelanta** `proximoNumero` si hace falta
(nunca lo retrocede). Sin eso las dos formas se pisarían: alguien transcribe
a mano la `FC A 00001-00000043` cuando la serie venía en 43, el contador se
queda en 43, y la primera alta automática pide un número ya emitido y recibe
un 409 que nadie va a poder explicar.

Mantener la serie al día también importa para el día que se encienda
`loNumeraElSistema` en un tipo que hasta entonces se transcribía: el punto de
partida ya está bien.

### Cómo cambió la asignación de números por dentro

`proximoNumero` pasó a ser la fuente de verdad, en lugar del
`max(numero) + 1` que la API calculaba al vuelo. Y con eso **el lock de aviso
dejó de hacer falta**.

Antes sí era necesario: el peligro era el fantasma —dos transacciones leyendo
el mismo máximo porque la fila que la otra acababa de insertar no estaba en su
barrido— y un lock de filas existentes no cubre una fila que todavía no
existe. Con la serie materializada hay una fila concreta que bloquear: el
`UPDATE ... SET proximo_numero = proximo_numero + 1 RETURNING` toma el lock de
esa fila y PostgreSQL re-evalúa el valor después de obtenerlo, así que dos
altas simultáneas incrementan una después de la otra.

Las dos propiedades de antes se conservan: **25 altas simultáneas de la misma
serie dan 25 números distintos y contiguos**, y un alta que falla no consume
el número porque el `UPDATE` se deshace con el `ROLLBACK`.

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

Orígenes permitidos por defecto, los dos:

```
http://localhost:3000
http://127.0.0.1:3000
```

Van los dos porque **para el navegador `localhost` y `127.0.0.1` son orígenes
distintos**, aunque resuelvan a la misma máquina. El síntoma de que falte uno
es confuso: la página carga bien y todas las llamadas fallan después con
"Failed to fetch".

`credentials: true` está activo, así que **`fetch` necesita
`credentials: 'include'`** para que viaje la cookie de refresh.

Un origen no permitido recibe **403** con `codigo: "NO_AUTORIZADO"` y queda en
el log como `warn`. Si el panel se muda a otro puerto hay que agregarlo a
`CORS_ORIGINS` (está en el `.env` de la raíz del backend, y en `backend/.env`
si la API corre fuera de Docker).

---

## Usuarios de prueba

Ya cargados en el contenedor local. Contraseña de los cuatro:
`ClaveDePrueba123`

| email | rol | ve | notas |
|---|---|---|---|
| `admin@somosbasalto.com` | `administrador` | todo | los 7 módulos en lectura y escritura; también agente interno |
| `admin.prueba@basalto.com` | `administrador` | todo | ídem; también es agente interno |
| `agente.prueba@basalto.com` | `agente` | todos los clientes | |
| `cliente.prueba@acme.com` | `usuario_cliente` | solo ACME Prueba S.A. | |

Están en **`db/datos-prueba.sql`**, que es idempotente y reproducible. No se
ejecuta solo con `docker compose up`, a propósito: si estuviera en la cadena
de inicialización, cualquiera que copie ese compose a otro entorno se llevaría
usuarios con una contraseña publicada. Para aplicarlo:

```bash
docker compose cp db/datos-prueba.sql db:/tmp/dp.sql
docker compose exec -T -e PGCLIENTENCODING=UTF8 db psql -U basalto -d basalto -f /tmp/dp.sql
```

Son datos de desarrollo en un contenedor local. No sirven para nada fuera de
esta máquina.

---

## Pendientes del backend

Para que el frontend no los asuma disponibles:

- **Restablecimiento de contraseña** para una cuenta ya activa: no existe.
  `POST /usuarios/:id/invitacion` sirve solo para quien todavía no definió la
  suya, y da 409 en cualquier otro caso.
- **Cambio de contraseña** por el propio usuario: tampoco existe todavía.
- **Análisis antivirus de los adjuntos**: no existe. Hallazgo abierto.
- **No hay tablas de stock.** `inventario` es hoy solo una marca de
  intención: no hay existencias, depósitos ni movimientos detrás. No prometas
  un stock en la pantalla.
- **Coherencia partner ↔ lista**: nada impide asignarle a un partner
  `cliente` una lista de clasificación `proveedor`. Decisión del usuario de no
  validarlo por ahora; queda como deuda.
- **`comprobantes` para un `usuario_cliente`**: ningún rol del seed le da el
  módulo, así que hoy recibe 403 en las cuatro rutas. El filtro de alcance
  está implementado; falta decidir si ese rol debe ver sus propios
  comprobantes y otorgar el permiso.
- **Dirección del comprobante (venta o compra): no está guardada.**
  `comprobantes` apunta a `partners` y ninguna columna dice hacia qué lado
  suma; se deduce del tipo (una `OP` es de compra) y de la clasificación del
  partner. Por eso el POST no valida el producto contra `venta`/`compra`. Si
  hace falta reportar compras y ventas por separado, conviene resolverlo con
  una tabla de tipos de comprobante —qué letras admite cada uno, hacia qué
  lado suma— antes de que el panel empiece a deducirlo por su cuenta.
- **El descuento de cabecera prorrateado no se devuelve desglosado por
  alícuota.** El comprobante trae los totales ya calculados, pero no la tabla
  «por cada alícuota: base imponible e IVA», que es lo que necesita un PDF
  fiscal de verdad. Hoy el cliente la puede reconstruir con los cinco pasos
  documentados; si hace falta imprimir un comprobante fiscal, conviene que la
  devuelva el servidor para que no haya dos implementaciones del prorrateo.
- **La tabla de combinaciones válidas tipo ↔ letra sigue sin existir.** Los
  dos enums están sueltos en la base, sin CHECK cruzado, así que nada impide
  una `FC` con letra `X`. La migración 007 cubre el caso que se pidió —
  `letraFija` hace que el servidor rechace otra letra cuando la configuración
  la fija — pero eso no es lo mismo que saber qué letras admite cada tipo.
  Cerrarlo necesita decidir las reglas, no sólo guardarlas.
- **Nada de esto es facturación electrónica.** No hay CAE, ni vencimiento de
  CAE, ni estado de autorización: el sistema **registra** comprobantes, no los
  emite ante ARCA. Si eso entra en el alcance son columnas nuevas y un estado
  por comprobante, y entonces el «no se edita» hay que revisarlo entero.
- **Los datos del partner no quedan congelados en el comprobante.** El
  comprobante guarda `id_partner` y nada más: la razón social, el CUIT y la
  condición de IVA se leen de `partners`, que es una tabla viva. Un documento
  reimpreso un año después sale con los datos de hoy, no con los que tenía el
  papel original — si a un partner le cambia la condición de IVA o se le
  corrige un CUIT, la copia impresa y la archivada dejan de decir lo mismo.
  Es el mismo problema que el módulo evita en todo lo demás, escapándose por
  la ruta de la impresión. La solución es guardar en el comprobante esos tres
  datos **tal como estaban al emitir** (que es por lo que los sistemas de
  facturación los duplican, y no es redundancia); son columnas nuevas, una
  migración y una decisión de negocio.
- **El orden de carga de los renglones no se puede reconstruir.**
  `detalle_comprobantes` no tiene columna de orden, así que el detalle los
  devuelve por `id_detalle_comprobante`: estable entre lecturas, pero no es el
  orden en que se cargaron. Si importa en pantalla, hace falta una columna
  `orden` y una migración.
- **Miniaturas** (`GET /archivos/:id?miniatura=true`): no implementado.
  Mostrar veinte imágenes en la grilla del explorador baja veinte archivos
  completos. No es urgente mientras sean capturas chicas.
- Responden hoy: `auth` (incluidas las invitaciones), `tickets` (completo),
  `partners` (listado + detalle), `agentes` (listado), `usuarios` (completo),
  `roles`, `archivos` (subida, descarga y explorador), `productos`,
  `unidades`, `listas-precios`, `comprobantes` y `configuracion`.
