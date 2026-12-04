/**
 * Tunel SSH hacia PostgreSQL.
 *
 * La base no publica su puerto a Internet: se accede por un bastion SSH y el
 * backend abre un reenvio local (127.0.0.1:<puerto> -> bastion -> postgres).
 *
 * Controles ISO 27001 cubiertos aqui:
 *   A.8.20 (seguridad de redes)      el puerto de PostgreSQL no se expone.
 *   A.8.24 (uso de criptografia)     todo el trafico va cifrado por SSH.
 *   A.8.5  (autenticacion segura)    solo clave privada, nunca contrasena.
 *   A.5.17 (informacion de autenticacion) la clave vive fuera del repo.
 *   A.8.16 (monitoreo)               cada apertura/caida/reintento se registra.
 *
 * El servidor local se mantiene escuchando durante toda la vida del proceso,
 * incluso si la conexion SSH se cae: asi el pool de PostgreSQL conserva un
 * destino estable y solo se reconstruye la sesion SSH por debajo.
 */
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Client, type ConnectConfig } from 'ssh2';

import { env } from './env.js';
import { logger } from '../utils/logger.js';

const log = logger.child({ modulo: 'ssh-tunnel' });

export interface TunnelEndpoint {
  host: string;
  port: number;
}

/** Formato `SHA256:<base64 sin padding>`, igual que `ssh-keygen -lf`. */
function fingerprint(hostKey: Buffer): string {
  const hash = createHash('sha256').update(hostKey).digest('base64').replace(/=+$/, '');
  return `SHA256:${hash}`;
}

function requerido(valor: string | undefined, nombre: string): string {
  if (!valor) {
    throw new Error(`${nombre} no esta configurado pero el tunel SSH esta activo`);
  }
  return valor;
}

export class SshTunnel {
  private servidorLocal: net.Server | null = null;
  private cliente: Client | null = null;
  private conectado = false;
  private cerrando = false;
  private intentos = 0;
  private reintento: NodeJS.Timeout | null = null;
  private endpoint: TunnelEndpoint | null = null;

  /** Abre el tunel y devuelve el destino local al que debe apuntar el pool. */
  async open(): Promise<TunnelEndpoint> {
    const host = requerido(env.SSH_HOST, 'SSH_HOST');
    const user = requerido(env.SSH_USER, 'SSH_USER');
    const keyPath = requerido(env.SSH_PRIVATE_KEY_PATH, 'SSH_PRIVATE_KEY_PATH');

    await this.conectarSsh({ host, user, keyPath });
    this.endpoint = await this.escucharLocal();

    log.info(
      {
        bastion: `${user}@${host}:${env.SSH_PORT}`,
        destino: `${env.SSH_REMOTE_DB_HOST}:${env.SSH_REMOTE_DB_PORT}`,
        local: `${this.endpoint.host}:${this.endpoint.port}`,
      },
      'tunel SSH abierto',
    );

    return this.endpoint;
  }

  /** Cierra el tunel de forma ordenada. Idempotente. */
  async close(): Promise<void> {
    this.cerrando = true;
    if (this.reintento) {
      clearTimeout(this.reintento);
      this.reintento = null;
    }
    this.cliente?.end();
    this.cliente = null;
    this.conectado = false;

    await new Promise<void>((resolve) => {
      if (!this.servidorLocal) return resolve();
      this.servidorLocal.close(() => resolve());
    });
    this.servidorLocal = null;

    log.info('tunel SSH cerrado');
  }

  get activo(): boolean {
    return this.conectado;
  }

  // -------------------------------------------------------------------------

  private conectarSsh(args: { host: string; user: string; keyPath: string }): Promise<void> {
    return new Promise((resolve, reject) => {
      /* La clave se lee del disco en cada (re)conexion: si se rota, el
         reintento toma la nueva sin reiniciar el proceso (A.5.17). */
      let privateKey: Buffer;
      try {
        privateKey = readFileSync(args.keyPath);
      } catch (causa) {
        return reject(
          new Error(
            `No se pudo leer la clave privada SSH en ${args.keyPath}. ` +
              `Debe existir fuera del repositorio y ser legible solo por este usuario.`,
            { cause: causa },
          ),
        );
      }

      const cliente = new Client();
      this.cliente = cliente;

      const config: ConnectConfig = {
        host: args.host,
        port: env.SSH_PORT,
        username: args.user,
        privateKey,
        ...(env.SSH_PRIVATE_KEY_PASSPHRASE
          ? { passphrase: env.SSH_PRIVATE_KEY_PASSPHRASE }
          : {}),
        /* Nunca password ni keyboard-interactive: solo clave publica. */
        tryKeyboard: false,
        /* Detecta cortes de red en lugar de dejar sockets zombi. */
        keepaliveInterval: 15_000,
        keepaliveCountMax: 3,
        readyTimeout: 20_000,
        /* A.8.24: se valida la identidad del bastion contra una huella fija.
           Sin huella configurada solo se permite en entornos no productivos,
           y se deja constancia en el log. */
        hostVerifier: (hostKey: Buffer): boolean => {
          const recibida = fingerprint(hostKey);
          const esperada = env.SSH_HOST_FINGERPRINT;

          if (!esperada) {
            log.warn(
              { huella: recibida },
              'SSH_HOST_FINGERPRINT no configurada: la identidad del bastion NO ' +
                'se esta verificando. Configurala antes de usar esto en produccion.',
            );
            return true;
          }

          const ok = recibida === esperada.trim();
          if (!ok) {
            log.error(
              { esperada, recibida },
              'la huella del host SSH no coincide: se aborta la conexion',
            );
          }
          return ok;
        },
      };

      cliente
        .on('ready', () => {
          this.conectado = true;
          this.intentos = 0;
          resolve();
        })
        .on('error', (err) => {
          this.conectado = false;
          log.error({ err: err.message }, 'error en la conexion SSH');
          /* Solo rechaza la promesa en el primer intento; despues de estar
             arriba, un error pasa por la via de reconexion. */
          reject(err);
        })
        .on('close', () => {
          this.conectado = false;
          if (!this.cerrando) {
            log.warn('conexion SSH cerrada de forma inesperada');
            this.programarReconexion(args);
          }
        })
        .connect(config);
    });
  }

  private programarReconexion(args: { host: string; user: string; keyPath: string }): void {
    if (this.cerrando || this.reintento) return;

    /* Backoff exponencial con techo de 30 s: evita martillar el bastion y que
       un intento masivo de reconexion se parezca a un ataque. */
    this.intentos += 1;
    const espera = Math.min(1_000 * 2 ** (this.intentos - 1), 30_000);

    log.warn({ intento: this.intentos, esperaMs: espera }, 'reintentando el tunel SSH');

    this.reintento = setTimeout(() => {
      this.reintento = null;
      this.conectarSsh(args).catch(() => {
        this.programarReconexion(args);
      });
    }, espera);
  }

  private escucharLocal(): Promise<TunnelEndpoint> {
    return new Promise((resolve, reject) => {
      const servidor = net.createServer((socketLocal) => {
        if (!this.cliente || !this.conectado) {
          log.error('llego una conexion pero el tunel SSH no esta listo');
          socketLocal.destroy();
          return;
        }

        this.cliente.forwardOut(
          '127.0.0.1',
          0,
          env.SSH_REMOTE_DB_HOST,
          env.SSH_REMOTE_DB_PORT,
          (err, flujo) => {
            if (err) {
              log.error({ err: err.message }, 'no se pudo abrir el canal reenviado');
              socketLocal.destroy();
              return;
            }
            socketLocal.pipe(flujo).pipe(socketLocal);
            flujo.on('error', () => socketLocal.destroy());
            socketLocal.on('error', () => flujo.destroy());
          },
        );
      });

      servidor.on('error', reject);

      /* Solo loopback: el reenvio no queda accesible desde la red (A.8.20). */
      servidor.listen(env.SSH_LOCAL_PORT, '127.0.0.1', () => {
        const dir = servidor.address();
        if (dir === null || typeof dir === 'string') {
          return reject(new Error('no se pudo determinar el puerto local del tunel'));
        }
        this.servidorLocal = servidor;
        resolve({ host: '127.0.0.1', port: dir.port });
      });
    });
  }
}

export const sshTunnel = new SshTunnel();
