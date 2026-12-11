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

  async enviarComprobante(datos: {
    para: string;
    nombreDestinatario: string;
    razonSocialPartner: string;
    idComprobante: string;
    etiqueta: string;
    tipoDescripcion: string;
    fechaEmision: string;
    fechaVencimiento: string | null;
    moneda: 'ARS' | 'USD';
    total: number;
    mensaje?: string | undefined;
    adjunto?: {
      filename: string;
      path: string;
      contentType?: string | undefined;
    } | undefined;
  }): Promise<ResultadoEnvioCorreo> {
    const transporter = obtenerTransporter();
    if (!transporter) {
      logger.warn(
        { destinatario: datos.para, idComprobante: datos.idComprobante },
        'SMTP_HOST no configurado: no se envio comprobante por correo',
      );
      return { enviado: false, motivo: 'SMTP no configurado en el servidor' };
    }

    const enlace = construirEnlace(`/comprobantes/${datos.idComprobante}`);
    const incluirLogoCid = tieneLogoEmbebido();
    const importeFormateado = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: datos.moneda === 'USD' ? 'USD' : 'ARS',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(datos.total);

    const asunto = `Comprobante ${datos.etiqueta} · ${datos.razonSocialPartner} · BASALTO`;

    const parrafos: string[] = [
      `Te enviamos el comprobante ${datos.etiqueta} (${datos.tipoDescripcion}) correspondiente a ${datos.razonSocialPartner}.`,
    ];
    if (datos.mensaje && datos.mensaje.trim() !== '') {
      parrafos.push(datos.mensaje.trim());
    }

    const detalleTabla: { etiqueta: string; valor: string }[] = [
      { etiqueta: 'Comprobante', valor: datos.etiqueta },
      { etiqueta: 'Tipo', valor: datos.tipoDescripcion },
      { etiqueta: 'Fecha de emisión', valor: datos.fechaEmision },
      ...(datos.fechaVencimiento
        ? [{ etiqueta: 'Vencimiento', valor: datos.fechaVencimiento }]
        : []),
      { etiqueta: 'Importe total', valor: importeFormateado },
    ];

    const aviso = datos.adjunto
      ? `El archivo PDF (${datos.adjunto.filename}) se encuentra adjunto en este correo.`
      : 'Podés consultar el detalle completo del comprobante ingresando al Panel BASALTO.';

    const texto = [
      `Hola ${datos.nombreDestinatario},`,
      '',
      ...parrafos,
      '',
      ...detalleTabla.map((f) => `${f.etiqueta}: ${f.valor}`),
      '',
      aviso,
      '',
      `Ver en el panel: ${enlace}`,
    ].join('\n');

    const html = renderizarCorreoBasalto({
      preheader: `Comprobante ${datos.etiqueta} por ${importeFormateado}.`,
      titulo: datos.etiqueta,
      subtitulo: datos.tipoDescripcion,
      nombreDestinatario: datos.nombreDestinatario,
      parrafos,
      detalleTabla,
      boton: {
        texto: 'Ver comprobante en el panel',
        url: enlace,
      },
      aviso,
      incluirLogoCid,
    });

    const attachments: Array<{
      filename: string;
      path: string;
      cid?: string;
      contentType?: string;
    }> = [];

    if (incluirLogoCid) {
      attachments.push({
        filename: 'basalto-logo.png',
        path: RUTA_LOGO_BASALTO,
        cid: CID_LOGO_BASALTO,
      });
    }
    if (datos.adjunto) {
      attachments.push({
        filename: datos.adjunto.filename,
        path: datos.adjunto.path,
        ...(datos.adjunto.contentType ? { contentType: datos.adjunto.contentType } : {}),
      });
    }

    try {
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: datos.para,
        subject: asunto,
        text: texto,
        html,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
      return { enviado: true };
    } catch (error) {
      logger.error(
        { err: error, destinatario: datos.para, idComprobante: datos.idComprobante },
        'Error al enviar comprobante por SMTP',
      );
      return { enviado: false, motivo: 'Error al enviar correo por SMTP' };
    }
  },
};
