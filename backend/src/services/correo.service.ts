/**
 * Servicio de envio de correo electronico por SMTP (nodemailer).
 *
 * Se usa para enviar enlaces de invitacion (alta de usuario) y enlaces de
 * restablecimiento de contrasena. Si SMTP_HOST no esta configurado, degrada
 * con elegancia devolviendo `{ enviado: false }` para que el administrador
 * pueda copiar el enlace manualmente desde el panel.
 */
import nodemailer, { type Transporter } from 'nodemailer';

import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import {
  CID_LOGO_BASALTO,
  RUTA_LOGO_BASALTO,
  formatearFechaCorreo,
  renderizarCorreoBasalto,
  tieneLogoEmbebido,
} from './correo-plantilla.js';

export interface ResultadoEnvioCorreo {
  enviado: boolean;
  motivo?: string;
}

let transporterCache: Transporter | null = null;

function obtenerTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (transporterCache) return transporterCache;

  transporterCache = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER && env.SMTP_PASS
      ? {
          auth: {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          },
        }
      : {}),
  });

  return transporterCache;
}

function construirEnlace(rutaCanje: string): string {
  const base = env.FRONTEND_URL.replace(/\/+$/, '');
  const ruta = rutaCanje.startsWith('/') ? rutaCanje : `/${rutaCanje}`;
  return `${base}${ruta}`;
}

export const correoService = {
  estaConfigurado(): boolean {
    return Boolean(env.SMTP_HOST);
  },

  async enviarInvitacion(datos: {
    para: string;
    nombre: string;
    rutaCanje: string;
    fechaExpiracion: string;
    esRestablecimiento?: boolean;
  }): Promise<ResultadoEnvioCorreo> {
    const transporter = obtenerTransporter();
    if (!transporter) {
      logger.warn(
        { destinatario: datos.para, esRestablecimiento: Boolean(datos.esRestablecimiento) },
        'SMTP_HOST no configurado: no se envio correo de invitacion/restablecimiento',
      );
      return { enviado: false, motivo: 'SMTP no configurado' };
    }

    const enlace = construirEnlace(datos.rutaCanje);
    const esReset = Boolean(datos.esRestablecimiento);
    const fechaLegible = formatearFechaCorreo(datos.fechaExpiracion);
    const incluirLogoCid = tieneLogoEmbebido();

    const asunto = esReset
      ? 'Restablecé tu contraseña · Panel BASALTO'
      : 'Te invitaron al Panel BASALTO — definí tu contraseña';

    const texto = esReset
      ? [
          `Hola ${datos.nombre},`,
          '',
          'Recibimos una solicitud para restablecer tu contraseña en el Panel BASALTO.',
          'Usá el siguiente enlace de un solo uso para definir tu nueva contraseña:',
          '',
          enlace,
          '',
          `Este enlace es de un solo uso y vence el ${fechaLegible}.`,
          'Si no solicitaste este cambio, podés ignorar este correo; tu contraseña actual seguirá funcionando.',
        ].join('\n')
      : [
          `Hola ${datos.nombre},`,
          '',
          'Se creó tu cuenta en el Panel de gestión BASALTO.',
          'Usá el siguiente enlace de un solo uso para definir tu contraseña e ingresar:',
          '',
          enlace,
          '',
          `Este enlace es de un solo uso y vence el ${fechaLegible}.`,
        ].join('\n');

    const html = renderizarCorreoBasalto({
      preheader: esReset
        ? 'Usá este enlace de un solo uso para definir una nueva contraseña en BASALTO.'
        : 'Tu cuenta en BASALTO está lista. Definí tu contraseña para ingresar.',
      titulo: esReset ? 'Restablecé tu contraseña' : 'Bienvenido a BASALTO',
      subtitulo: 'Panel de gestión',
      nombreDestinatario: datos.nombre,
      parrafos: esReset
        ? [
            'Recibimos una solicitud para restablecer la contraseña de tu cuenta en el Panel de gestión BASALTO.',
            'Hacé clic en el siguiente botón para elegir una nueva contraseña de al menos 12 caracteres.',
          ]
        : [
            'Se creó tu cuenta en el Panel de gestión BASALTO.',
            'Para activar el acceso, hacé clic en el siguiente botón y definí tu propia contraseña de al menos 12 caracteres.',
          ],
      boton: {
        texto: esReset ? 'Restablecer contraseña' : 'Definir contraseña',
        url: enlace,
      },
      aviso: `Este enlace es de un solo uso y vence el ${fechaLegible}.`,
      ...(esReset
        ? {
            notaSeguridad:
              'Si no solicitaste este restablecimiento, podés ignorar este correo de forma segura: tu contraseña actual no cambiará.',
          }
        : {}),
      incluirLogoCid,
    });

    try {
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: datos.para,
        subject: asunto,
        text: texto,
        html,
        ...(incluirLogoCid
          ? {
              attachments: [
                {
                  filename: 'basalto-logo.png',
                  path: RUTA_LOGO_BASALTO,
                  cid: CID_LOGO_BASALTO,
                },
              ],
            }
          : {}),
      });
      return { enviado: true };
    } catch (error) {
      logger.error(
        { err: error, destinatario: datos.para, esRestablecimiento: esReset },
        'Error al enviar correo SMTP',
      );
      return { enviado: false, motivo: 'Error al enviar correo por SMTP' };
    }
  },
};
