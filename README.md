# BASALTO · Backend

API de BASALTO: mesa de ayuda y gestión comercial (partners, productos,
listas de precios, comprobantes).

El frontend vive en un repo aparte: **`C:\BSG\BSG-frontend`**.

---

## Estructura

```
BSG-backend/
├── docker-compose.yml            PostgreSQL + API (entorno local completo)
├── .env.example                  configuración de compose
├── db/
│   ├── schema.sql                schema definitivo · PostgreSQL 15+ · PK uuid
│   ├── seed.sql                  catálogos (módulos, roles, permisos, estados)
│   └── docker/                   scripts de inicialización del contenedor
├── backend/
│   ├── Dockerfile                destinos: desarrollo / producción
│   ├── src/
│   │   ├── config/               env, pool de PostgreSQL, túnel SSH
│   │   ├── routes/               ① qué endpoint, qué middlewares
│   │   ├── controllers/          ② HTTP ↔ dominio
│   │   ├── services/             ③ reglas de negocio
│   │   ├── repositories/         ④ SQL (la única capa que lo escribe)
│   │   ├── middlewares/          auth, RBAC, validación, errores, rate limit
│   │   ├── schemas/              validación de entrada (Zod)
│   │   ├── utils/                logger, errores, auditoría
│   │   └── types/
│   └── tests/
├── docs/
│   ├── arquitectura/
│   │   ├── contrato-api.md       contrato para el frontend
│   │   └── brief-frontend.md     encargo al agente de frontend
│   ├── seguridad/
│   │   └── ISO-27001-controles.md
│   └── EER-BASALTO-E01.pdf
└── README.md
```

### El patrón route → controller → service → repository

Cada capa tiene una sola razón para cambiar:

| capa | hace | no hace |
|---|---|---|
| **route** | declara método, path y cadena de middlewares | lógica |
| **controller** | lee `req`, llama al servicio, elige el código HTTP | validar, decidir permisos, SQL |
| **service** | reglas de negocio y autorización a nivel de registro | tocar `req`/`res`, SQL |
| **repository** | SQL parametrizado | reglas de negocio |

El resultado práctico: el servicio se testea sin levantar un servidor ni una
base, y leyendo el archivo de rutas se sabe qué controles atraviesa cada
endpoint — que es lo que una auditoría necesita poder verificar.

El repositorio es una cuarta capa sobre el patrón de tres que se pidió. Está
porque con SQL a mano mantiene el servicio limpio y permite aplicar el filtro
de alcance por cliente dentro de la consulta. Si preferís tres capas, el
repositorio se absorbe en el servicio sin tocar nada más.

---

## Puesta en marcha

Todo corre en contenedores. No hace falta Node instalado en el host.

```bash
cp .env.example .env
# generar el secreto y pegarlo en JWT_SECRET:
#   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

docker compose up -d --build
```

Eso levanta las dos cosas:

| | dónde | |
|---|---|---|
| PostgreSQL | `127.0.0.1:5433` | el schema y los catálogos se crean en el primer arranque |
| API | `http://localhost:4000/api/v1` | |

```bash
curl http://localhost:4000/api/v1/health      # {"estado":"ok"}
docker compose logs -f api                    # logs de la API
docker compose restart api                    # reiniciar solo la API
docker compose down                           # detener, conservando datos
docker compose down -v                        # detener y BORRAR los datos
```

El contenedor de la API tiene **recarga en caliente**: `backend/src` está
montado y al editar un archivo el proceso se reinicia solo.

Los dos puertos se publican **solo en loopback**: nada queda expuesto a la red
local.

### Correr la API fuera de Docker

Sigue funcionando, y es más cómodo para depurar con breakpoints:

```bash
docker compose stop api   # liberar el puerto 4000
cd backend
cp .env.example .env      # este es OTRO .env, el del backend
npm install
npm run dev
```

Hay **dos archivos `.env` y no son el mismo**: el de la raíz configura los
contenedores y usa `DB_HOST=db` (el nombre del servicio en la red de compose);
`backend/.env` configura la API cuando corre en el host y apunta a
`127.0.0.1:5433`.

| script | |
|---|---|
| `npm run dev` | desarrollo con recarga (fuera de Docker) |
| `npm run dev:docker` | lo que corre dentro del contenedor (recarga por sondeo) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` / `start` | compilar y correr |
| `npm test` | vitest |
| `npm run audit` | `npm audit --audit-level=high` |

### Base de datos

El puerto del host es **5433** porque esta máquina ya tiene un PostgreSQL 18
propio en el 5432.

`schema.sql` y `seed.sql` corren **solo en la primera creación del volumen**.
Si editás el schema, para re-aplicarlo hace falta `docker compose down -v` y
volver a levantar — lo cual **borra todos los datos**. En cuanto tengas datos
que te importen, pasá a migraciones versionadas.

### Túnel SSH

En desarrollo está apagado (`SSH_TUNNEL_ENABLED=false`) y se va directo al
contenedor. En staging y producción se activa: el pool apunta al extremo local
del túnel y `DB_HOST`/`DB_PORT` se ignoran.

Solo autenticación por clave privada, que vive **fuera del repo**. En
producción `SSH_HOST_FINGERPRINT` es obligatoria y el proceso no arranca sin
ella; se obtiene con:

```bash
ssh-keyscan -t ed25519 <host> | ssh-keygen -lf -
```

---

## Seguridad

Los controles ISO 27001 implementados, cómo se verificaron y **qué falta**
están en [`docs/seguridad/ISO-27001-controles.md`](docs/seguridad/ISO-27001-controles.md).

Vale la pena leer la primera sección: ISO 27001 se certifica sobre un sistema
de gestión, no sobre el código. Lo que hay acá es la parte técnica del Anexo A
— necesaria, no suficiente.
