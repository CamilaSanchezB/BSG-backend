# =====================================================================
# BASALTO backend
#
# Dos destinos:
#   desarrollo  -> tsx watch, recarga al editar src/ (es el que usa
#                  docker-compose.yml para el entorno local)
#   produccion  -> compilado a dist/, sin dependencias de desarrollo
#
# Base Debian slim y no Alpine a proposito: @node-rs/argon2 trae binarios
# precompilados por plataforma y la variante glibc es la que menos sorpresas
# da. Con musl hay que confiar en que el lockfile incluya el paquete
# -linux-x64-musl, y si falta el fallo aparece recien al primer login.
#
# ISO 27001 A.8.28 / A.8.9:
#   * corre como usuario sin privilegios (`node`, uid 1000)
#   * ningun secreto queda en la imagen: todo entra por variables de entorno
#   * .dockerignore excluye .env, node_modules, dist y .git
# =====================================================================

ARG NODE_VERSION=24-slim

# ---------------------------------------------------------------------
FROM node:${NODE_VERSION} AS base

WORKDIR /app

# Node como PID 1 recibe SIGTERM y server.ts ya hace el apagado ordenado
# (cierra el pool y el tunel antes de salir), asi que no hace falta un init.
ENV NODE_ENV=development \
    PORT=4000

# Raiz de los adjuntos, creada con el dueno correcto ANTES de que se monte
# el volumen. Un volumen con nombre que se monta sobre un directorio que ya
# existe en la imagen hereda el dueno de ese directorio; si no existiera,
# Docker lo crearia como root y el proceso (que corre como `node`) no
# podria escribir ahi.
RUN mkdir -p /var/lib/basalto/archivos \
    && chown -R node:node /var/lib/basalto

# ---------------------------------------------------------------------
# Dependencias completas, en su propia capa: solo se reinstalan cuando
# cambia package-lock.json, no en cada edicion de codigo.
FROM base AS deps

COPY package.json package-lock.json ./
RUN npm ci


# ---------------------------------------------------------------------
# Destino de desarrollo
FROM base AS desarrollo

COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src

USER node
EXPOSE 4000

# nodemon --legacy-watch en lugar de `tsx watch`.
#
# `tsx watch` usa fs.watch, que depende de inotify, y los eventos de inotify
# NO cruzan un bind mount del sistema de archivos de Windows hacia un
# contenedor Linux: el archivo cambia y el watcher nunca se entera. tsx no
# tiene opcion de polling (no usa chokidar), asi que la recarga la hace
# nodemon en modo --legacy-watch, que sondea en vez de escuchar eventos.
#
# Fuera de Docker esto no hace falta: `npm run dev` usa tsx watch directo.
# `node --import tsx` y no `tsx` a secas: el binario de tsx lanza un proceso
# hijo, y la senal de reinicio de nodemon se queda en el wrapper. El hijo
# sobrevive reteniendo el puerto 4000, el proceso nuevo no puede bindear y
# queda sirviendo codigo viejo. Con --import, tsx es un loader dentro del
# mismo proceso de node y la senal llega a quien tiene que llegar.
CMD ["node_modules/.bin/nodemon", "--legacy-watch", "--watch", "src", "--ext", "ts,json", "--exec", "node --import tsx src/server.ts"]


# ---------------------------------------------------------------------
FROM deps AS build

COPY package.json tsconfig.json ./
COPY src ./src
RUN npm run build


# ---------------------------------------------------------------------
# Destino de produccion
FROM base AS produccion

ENV NODE_ENV=production

COPY package.json package-lock.json ./
# --omit=dev deja afuera tsx, typescript, vitest y pino-pretty.
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/src/assets ./dist/assets

USER node
EXPOSE 4000

CMD ["node", "dist/server.js"]
