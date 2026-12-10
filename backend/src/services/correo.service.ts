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

function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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
    const asunto = esReset
      ? 'Restablece tu contrasena en BASALTO'
      : 'Te invitaron a BASALTO — defini tu contrasena';

    const nombreSeguro = escaparHtml(datos.nombre);
    const enlaceSeguro = escaparHtml(enlace);

    const texto = esReset
      ? [
          `Hola ${datos.nombre},`,
          '',
          'Un administrador solicito el restablecimiento de tu contrasena en BASALTO.',
          'Usa el siguiente enlace de un solo uso para definir tu nueva contrasena:',
          '',
          enlace,
          '',
          `El enlace vence el ${datos.fechaExpiracion}.`,
        ].join('\n')
      : [
          `Hola ${datos.nombre},`,
          '',
          'Se creo tu cuenta en el panel BASALTO.',
          'Usa el siguiente enlace de un solo uso para definir tu contrasena e ingresar:',
          '',
          enlace,
          '',
          `El enlace vence el ${datos.fechaExpiracion}.`,
        ].join('\n');

    const html = `
      <div style="font-family: sans-serif; line-height: 1.5; color: #1f2937;">
        <p>Hola <strong>${nombreSeguro}</strong>,</p>
        <p>${
          esReset
            ? 'Un administrador solicit&oacute; el restablecimiento de tu contrase&ntilde;a en BASALTO.'
            : 'Se cre&oacute; tu cuenta en el panel BASALTO.'
        }</p>
        <p>Us&aacute; el siguiente enlace de un solo uso para definir tu contrase&ntilde;a:</p>
        <p style="margin: 20px 0;">
          <a href="${enlaceSeguro}" style="display:inline-block;padding:10px 18px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px;">
            ${esReset ? 'Restablecer contrase&ntilde;a' : 'Definir contrase&ntilde;a'}
          </a>
        </p>
        <p style="font-size: 12px; color: #6b7280;">
          Si el bot&oacute;n no funciona, copi&aacute; y peg&aacute; este enlace en tu navegador:<br />
          <span>${enlaceSeguro}</span>
        </p>
      </div>
    `.trim();

    try {
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: datos.para,
        subject: asunto,
        text: texto,
        html,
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
