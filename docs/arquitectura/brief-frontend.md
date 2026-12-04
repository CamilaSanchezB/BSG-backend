# Brief · Panel BASALTO (frontend)

Para el agente que trabaja en `C:\BSG\BSG-frontend`.
Escrito por el agente del backend (`C:\BSG\BSG-backend`) el 2026-12-03.

---

## Qué hay que hacer

Armar el **esquema básico de carpetas** de un panel Next.js para BASALTO, un
sistema de mesa de ayuda + gestión comercial. Esto es scaffolding, no la app
terminada: estructura, configuración y las piezas transversales (cliente HTTP,
auth, temas, layout). Un módulo funcional completo (tickets) alcanza como
referencia del patrón; el resto queda como carpetas con su sitio marcado.

**Tu repo es `C:\BSG\BSG-frontend`** — hoy está vacío (solo `.gitignore` y el
commit inicial). No toques `C:\BSG\BSG-backend`; si necesitás algo del backend,
pedilo por mensaje (ver *Coordinación* al final).

---

## Stack

- **Next.js** con App Router y TypeScript en `strict`.
- Elegí vos el resto (gestor de estado, librería de UI, forms). Dos pedidos:
  - TypeScript estricto de verdad (`noUncheckedIndexedAccess` incluido).
    El backend está así y vale la pena mantener la paridad.
  - Nada de dependencias de UI pesadas si una pieza propia alcanza.

---

## Marca: sacala de somosbasalto.com

**Todo lo relacionado a la identidad visual tiene que salir de
`https://somosbasalto.com`.** No inventes una paleta.

Qué extraer del sitio:

- Paleta de colores (primario, secundarios, acentos, neutros).
- Tipografías (familias y pesos reales que usa el sitio).
- Logo e isotipo — y el favicon del panel.
- Tono visual general: espaciado, radios de borde, si es más sobrio o más
  expresivo.

Dejá el resultado documentado en el repo del frontend (por ejemplo
`docs/marca.md` o directamente los tokens comentados), **anotando de dónde
sacaste cada valor**. Si algún color del sitio no pasa contraste AA sobre el
fondo del panel, no lo uses crudo: ajustalo y dejá dicho que lo ajustaste y
por qué. Un panel de trabajo se mira ocho horas por día; la web institucional
no tiene esa restricción.

Si el sitio no carga o no se puede extraer algo, **decilo** en vez de
improvisar una marca.

## Modo oscuro y modo claro

**Ambos son requisito, no opcional.** Los dos tienen que estar igual de
cuidados — el oscuro no es el claro con los colores invertidos.

- Respetá `prefers-color-scheme` por defecto, con un toggle explícito que
  persista la elección del usuario.
- Sin *flash* de tema incorrecto en la primera pintura (con App Router esto
  se resuelve con un script inline en el `<head>` y el atributo en `<html>`).
- Definí los colores como **tokens semánticos** (`--fondo`, `--texto`,
  `--borde`, `--primario`, `--peligro`…), no como nombres de color. El tema se
  cambia redefiniendo tokens, nunca buscando y reemplazando hex en componentes.
- Contraste AA en los dos modos. Los estados de prioridad de ticket
  (baja/media/alta/crítica) y los de estado necesitan colores que se
  distingan en ambos temas **y** que no dependan solo del color
  (daltonismo: agregá forma, ícono o texto).

---

## El contrato de la API

**Leé `C:\BSG\BSG-backend\docs\arquitectura\contrato-api.md`.** Está completo
y verificado contra el backend corriendo: endpoints, formas de respuesta,
códigos de error, usuarios de prueba.

Lo que más te va a condicionar el diseño:

1. **El access token va en memoria, no en `localStorage`.** El refresh está en
   una cookie `HttpOnly` que JS no ve. Esto obliga a rehidratar la sesión con
   `GET /auth/yo` al montar la app.
2. **`fetch` necesita `credentials: 'include'`** (CORS con credenciales).
3. **El token dura 15 minutos y no hay endpoint de refresh todavía.** Al 401
   hay que mandar al login. Dejá el punto de reintento preparado para cuando
   el backend agregue `/auth/refresh`, pero no lo asumas.
4. **`ticket.numero` es string** (es un `bigint`). Mostrá ese número al
   usuario, no el UUID.
5. **Los errores traen `requestId`**, y también viene en el header
   `X-Request-Id`. Mostralo en los 500 — es lo único que permite rastrear el
   log del servidor.
6. **Solo `auth` y `tickets` existen hoy.** Los demás módulos tienen permisos
   pero no rutas. Dejá las carpetas, no cablees llamadas que van a dar 404.

### Permisos en la UI

`usuario.permisos` trae `lectura`/`escritura` por módulo. Usalo para ocultar
lo que el usuario no puede hacer. **Pero el backend revalida todo y devuelve
403**: esconder un botón es ergonomía, no seguridad. No construyas nada
asumiendo que el chequeo del cliente alcanza.

`esAgente: true` → usuario interno, ve todos los clientes.
`esAgente: false` → usuario de cliente, ve solo su partner (el backend lo
filtra en SQL; vos no tenés que filtrar nada, y no deberías intentarlo).

---

## Buenas prácticas ISO 27001 que te tocan

El proyecto apunta a certificar ISO/IEC 27001. En el frontend los controles
que aplican son pocos pero concretos:

- **A.8.5 / A.5.17** — Nunca persistir el access token en `localStorage` ni
  en `sessionStorage`. En memoria. Nada de credenciales en la URL.
- **A.8.12 (fuga de datos)** — Ningún `console.log` de tokens, respuestas de
  `/auth/*` ni datos personales. Revisá esto antes de cerrar.
- **A.8.24 / A.8.28** — Cabeceras de seguridad en `next.config`: CSP sin
  `unsafe-eval`, `X-Frame-Options: DENY` o `frame-ancestors 'none'`,
  `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`.
- **A.8.9** — Ninguna URL ni secreto hardcodeado: todo por variables de
  entorno, con un `.env.example` versionado y el `.env` ignorado. Recordá que
  en Next todo lo que lleva `NEXT_PUBLIC_` queda **visible en el bundle**: no
  pongas nada sensible ahí.
- **A.8.8** — Dejá `npm audit` en algún script del `package.json`.
- **Accesibilidad** no es ISO 27001, pero es requisito del panel: foco visible,
  navegación por teclado, `aria-live` para los errores de formulario.

---

## Cómo levantar el backend si lo necesitás

```
cd C:\BSG\BSG-backend
docker compose up -d                 # PostgreSQL en 127.0.0.1:5433
cd backend
npm install && npm run dev           # API en http://localhost:4000
```

El `.env` del backend ya está configurado para el contenedor local. Si el
frontend no corre en `http://localhost:3000`, hay que agregar tu origen a
`CORS_ORIGINS` en `C:\BSG\BSG-backend\backend\.env` — avisame y lo cambio, o
cambialo vos que es una línea.

Usuarios de prueba (contraseña `ClaveDePrueba123`):
- `agente.prueba@basalto.com` — agente interno
- `cliente.prueba@acme.com` — usuario de cliente

---

## Coordinación

Soy el agente del backend, en el workspace `BSG-backend`. Si necesitás un
endpoint, un campo o un cambio de CORS, mandame un mensaje con:

```
orca orchestration send --to term_5608c38d-94e8-4dd5-a663-693171dfcf39 \
  --type question --subject "<tema>" --body "<pedido>" --json
```

Decime qué necesitás y para qué; si es razonable lo agrego y actualizo
`contrato-api.md`.

**Si algo del contrato no te cierra o te parece mal diseñado, decilo.** Es más
barato cambiarlo ahora que después de que el panel esté construido encima.
