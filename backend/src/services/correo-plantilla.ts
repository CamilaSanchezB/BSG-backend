/**
 * Plantilla HTML de correos con la identidad visual del Panel BASALTO.
 *
 * Tokens tomados de `BSG-frontend/src/estilos/tokens.css` (tema claro):
 *   --fondo:                #f6f7f9
 *   --superficie:           #ffffff
 *   --superficie-hundida:   #eceef1
 *   --texto:                #2b2b2b
 *   --texto-suave:          #5c5f66
 *   --texto-tenue:          #5f6269
 *   --borde:                #dcdfe4
 *   --primario:             #ff9100
 *   --primario-borde:       #b35f00
 *   --primario-suave:       #fff1dd
 *   --primario-texto:       #9a4f00
 *   --texto-sobre-primario: #2b2b2b
 *   isotipo tricolor:       #a8050e / #ff9100 / #ffc400
 *
 * Se usa maquetado por tablas + estilos inline para compatibilidad con
 * Gmail, Outlook y Apple Mail.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR_ACTUAL = dirname(fileURLToPath(import.meta.url));
export const RUTA_LOGO_BASALTO = join(DIR_ACTUAL, '..', 'assets', 'imagotipo-horizontal.png');
export const CID_LOGO_BASALTO = 'basalto-logo@basalto';

const FUENTE_SANS =
  "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Arial, sans-serif";
const FUENTE_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

export function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatearFechaCorreo(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(fecha);
}

export function tieneLogoEmbebido(): boolean {
  return existsSync(RUTA_LOGO_BASALTO);
}

export interface OpcionesCorreoBasalto {
  /** Texto corto visible en la vista previa de la bandeja de entrada. */
  preheader: string;
  /** Titulo principal dentro de la tarjeta. */
  titulo: string;
  /** Subtitulo opcional bajo el titulo. */
  subtitulo?: string;
  /** Nombre del destinatario (se escapa automaticamente). */
  nombreDestinatario: string;
  /** Parrafos del cuerpo (texto plano; se escapan automaticamente). */
  parrafos: string[];
  /** Filas opcionales de resumen (ej. datos clave de un comprobante). */
  detalleTabla?: { etiqueta: string; valor: string }[];
  /** Boton de accion principal. */
  boton: {
    texto: string;
    url: string;
  };
  /** Aviso destacado opcional (ej. vencimiento y un solo uso). */
  aviso?: string;
  /** Nota final opcional fuera del aviso (ej. si no solicitaste esto). */
  notaSeguridad?: string;
  /** Si true, referencia `cid:basalto-logo@basalto`. */
  incluirLogoCid: boolean;
}

export function renderizarCorreoBasalto(o: OpcionesCorreoBasalto): string {
  const preheader = escaparHtml(o.preheader);
  const titulo = escaparHtml(o.titulo);
  const subtitulo = o.subtitulo ? escaparHtml(o.subtitulo) : null;
  const nombre = escaparHtml(o.nombreDestinatario);
  const botonTexto = escaparHtml(o.boton.texto);
  const botonUrl = escaparHtml(o.boton.url);

  const logoHtml = o.incluirLogoCid
    ? `<img src="cid:${CID_LOGO_BASALTO}" alt="BASALTO" height="30" style="display:block;height:30px;width:auto;border:0;margin:0 auto;" />`
    : `<span style="display:inline-block;font-size:20px;font-weight:700;letter-spacing:0.06em;color:#2b2b2b;">BASALTO</span>`;

  const parrafosHtml = o.parrafos
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#2b2b2b;">${escaparHtml(p)}</p>`,
    )
    .join('');

  const detalleTablaHtml =
    o.detalleTabla && o.detalleTabla.length > 0
      ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0 0;border:1px solid #dcdfe4;border-radius:6px;border-collapse:separate;overflow:hidden;">
        ${o.detalleTabla
          .map(
            (fila, idx) => `
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#5c5f66;background-color:#f6f7f9;${idx > 0 ? 'border-top:1px solid #dcdfe4;' : ''}width:42%;font-weight:600;">
              ${escaparHtml(fila.etiqueta)}
            </td>
            <td style="padding:8px 12px;font-size:13px;color:#2b2b2b;background-color:#ffffff;${idx > 0 ? 'border-top:1px solid #dcdfe4;' : ''}font-weight:500;">
              ${escaparHtml(fila.valor)}
            </td>
          </tr>`,
          )
          .join('')}
      </table>`
      : '';

  const avisoHtml = o.aviso
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0 0;">
        <tr>
          <td style="background-color:#fff1dd;border-left:3px solid #ff9100;border-radius:6px;padding:12px 14px;font-size:13px;line-height:1.5;color:#2b2b2b;">
            ${escaparHtml(o.aviso)}
          </td>
        </tr>
      </table>`
    : '';

  const notaSeguridadHtml = o.notaSeguridad
    ? `<p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#5c5f66;">${escaparHtml(o.notaSeguridad)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${titulo}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f7f9;font-family:${FUENTE_SANS};color:#2b2b2b;-webkit-font-smoothing:antialiased;">
  <!-- Preheader oculto para vista previa de bandeja -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${preheader}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f6f7f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #dcdfe4;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(20,20,20,0.06),0 4px 12px rgba(20,20,20,0.06);">
          <!-- Franja superior con los colores del isotipo BASALTO -->
          <tr>
            <td style="padding:0;line-height:0;font-size:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="18%" height="4" style="background-color:#a8050e;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="58%" height="4" style="background-color:#ff9100;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="24%" height="4" style="background-color:#ffc400;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Cabecera con imagotipo y titulo -->
          <tr>
            <td align="center" style="padding:32px 32px 20px 32px;border-bottom:1px solid #dcdfe4;">
              ${logoHtml}
              <h1 style="margin:18px 0 0 0;font-size:20px;font-weight:700;line-height:1.25;color:#2b2b2b;">
                ${titulo}
              </h1>
              ${
                subtitulo
                  ? `<p style="margin:6px 0 0 0;font-size:13px;line-height:1.5;color:#5c5f66;">${subtitulo}</p>`
                  : ''
              }
            </td>
          </tr>

          <!-- Contenido principal -->
          <tr>
            <td style="padding:28px 32px 32px 32px;">
              <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#2b2b2b;">
                Hola <strong>${nombre}</strong>,
              </p>

              ${parrafosHtml}

              ${detalleTablaHtml}

              <!-- Boton primario igual al panel (#ff9100 con texto #2b2b2b) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0 0;">
                <tr>
                  <td align="center">
                    <a
                      href="${botonUrl}"
                      target="_blank"
                      rel="noopener noreferrer"
                      style="display:inline-block;background-color:#ff9100;color:#2b2b2b;border:1px solid #b35f00;border-radius:6px;padding:12px 24px;font-size:14px;font-weight:600;line-height:1.2;text-decoration:none;"
                    >
                      ${botonTexto}
                    </a>
                  </td>
                </tr>
              </table>

              ${avisoHtml}

              <!-- Enlace alternativo en superficie hundida -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0 0;">
                <tr>
                  <td style="font-size:12px;line-height:1.5;color:#5c5f66;padding-bottom:6px;">
                    Si el bot&oacute;n no funciona, copi&aacute; y peg&aacute; este enlace en tu navegador:
                  </td>
                </tr>
                <tr>
                  <td style="background-color:#eceef1;border:1px solid #dcdfe4;border-radius:6px;padding:10px 12px;font-family:${FUENTE_MONO};font-size:12px;line-height:1.45;color:#41454d;word-break:break-all;">
                    <a href="${botonUrl}" style="color:#9a4f00;text-decoration:none;">${botonUrl}</a>
                  </td>
                </tr>
              </table>

              ${notaSeguridadHtml}
            </td>
          </tr>
        </table>

        <!-- Pie de pagina -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;margin-top:16px;">
          <tr>
            <td align="center" style="font-size:12px;line-height:1.5;color:#5f6269;">
              Panel de gesti&oacute;n BASALTO &middot; Correo enviado autom&aacute;ticamente, no respondas a esta direcci&oacute;n.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
