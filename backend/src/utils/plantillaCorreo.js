// Diseño de marca de los correos: negro y rojo, con el logo, como el sitio.
// Solo tablas y estilos en línea: Gmail y Outlook ignoran las hojas de estilo.
// Todo texto que llega aquí se escapa; los correos nunca llevan HTML del usuario.

import { WHATSAPP_GIMNASIO } from "./clases.js";

const ROJO = "#dc2626";
const FUENTE = "Arial, Helvetica, sans-serif";

// Dirección pública del sitio: SITIO_URL o, si no está, el primer dominio de
// CORS_ORIGINS (el frontend en producción).
export const urlSitio = () => {
  const configurada =
    process.env.SITIO_URL ||
    (process.env.CORS_ORIGINS || "").split(",").map((origen) => origen.trim()).find(Boolean) ||
    "https://focuspowerfit.cl";

  return configurada.replace(/\/+$/, "");
};

export const escaparHtml = (valor) =>
  String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const parrafo = (texto, estilo = "") =>
  `<p style="margin:0 0 16px;font-family:${FUENTE};font-size:15px;line-height:1.6;color:#d4d4d4;${estilo}">${escaparHtml(texto)}</p>`;

const bloqueCodigo = (codigo) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
  <tr><td align="center" style="background:#000;border:2px dashed ${ROJO};border-radius:10px;padding:20px 12px;">
    <p style="margin:0;font-family:'Courier New', Courier, monospace;font-size:34px;font-weight:bold;letter-spacing:10px;color:#fff;">${escaparHtml(codigo)}</p>
  </td></tr>
</table>`;

const bloqueDetalles = (detalles) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;background:#000;border-left:4px solid ${ROJO};border-radius:8px;">
  ${detalles
    .map(
      ([etiqueta, valor]) => `<tr>
    <td style="padding:12px 16px;font-family:${FUENTE};font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#a3a3a3;width:35%;">${escaparHtml(etiqueta)}</td>
    <td style="padding:12px 16px;font-family:${FUENTE};font-size:16px;font-weight:bold;color:#fff;">${escaparHtml(valor)}</td>
  </tr>`
    )
    .join("")}
</table>`;

// El primer botón va en rojo; los siguientes, con borde.
const celdaBoton = ({ texto, url }, indice) => `<td align="center" style="padding:6px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="${indice === 0 ? `background:${ROJO};` : `border:2px solid ${ROJO};`}border-radius:8px;">
      <a href="${escaparHtml(url)}" target="_blank" style="display:inline-block;padding:${indice === 0 ? "14px 28px" : "12px 26px"};font-family:${FUENTE};font-size:15px;font-weight:bold;color:#fff;text-decoration:none;border-radius:8px;">${escaparHtml(texto)}</a>
    </td></tr></table>
  </td>`;

const bloqueBoton = (botones) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px auto 24px;">
  <tr>${botones.map(celdaBoton).join("")}</tr>
</table>`;

/**
 * Arma un correo con el diseño de la marca y su versión en texto.
 *
 * @param {object} contenido
 * @param {string} contenido.titulo     Título grande del correo.
 * @param {string} [contenido.etiqueta] Texto pequeño en rojo sobre el título.
 * @param {string[]} [contenido.parrafos]
 * @param {string} [contenido.codigo]   Código destacado (verificación, recuperación).
 * @param {[string, string][]} [contenido.detalles] Filas destacadas, por ejemplo día y hora.
 * @param {{ texto: string, url: string } | { texto: string, url: string }[]} [contenido.boton]
 *   Uno o más botones; el primero es el principal.
 * @param {string[]} [contenido.notas]  Texto pequeño al final del cuerpo.
 * @returns {{ html: string, text: string }}
 */
export function plantillaCorreo({
  titulo,
  etiqueta = "Focus Power Fit",
  parrafos = [],
  codigo,
  detalles = [],
  boton,
  notas = [],
}) {
  const sitio = urlSitio();
  const botones = boton ? [boton].flat() : [];
  const dominio = sitio.replace(/^https?:\/\//, "");

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escaparHtml(titulo)}</title>
</head>
<body style="margin:0;padding:0;background:#0a0a0a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0a0a0a;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#1a1a1a;border:1px solid #2a2a2a;border-radius:12px;">
      <!-- La cabecera es una imagen con su propio fondo negro y la línea roja:
           Gmail en modo oscuro invierte los colores del correo, pero no los de
           las imágenes, así que el logo se ve igual en cualquier modo. -->
      <tr><td align="center" style="background:#000;padding:0;border-radius:12px 12px 0 0;">
        <a href="${escaparHtml(sitio)}" target="_blank" style="text-decoration:none;display:block;">
          <img src="${escaparHtml(sitio)}/correo-cabecera.png" width="560" alt="FOCUS POWER FIT" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:12px 12px 0 0;font-family:${FUENTE};font-size:22px;font-weight:bold;letter-spacing:3px;color:#fff;">
        </a>
      </td></tr>
      <tr><td style="padding:32px 28px 12px;">
        <p style="margin:0 0 8px;font-family:${FUENTE};font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${ROJO};">${escaparHtml(etiqueta)}</p>
        <h1 style="margin:0 0 20px;font-family:${FUENTE};font-size:24px;line-height:1.3;color:#fff;">${escaparHtml(titulo)}</h1>
        ${parrafos.map((texto) => parrafo(texto)).join("\n        ")}
        ${codigo ? bloqueCodigo(codigo) : ""}
        ${detalles.length ? bloqueDetalles(detalles) : ""}
        ${botones.length ? bloqueBoton(botones) : ""}
        ${notas.map((texto) => parrafo(texto, "font-size:13px;color:#a3a3a3;")).join("\n        ")}
      </td></tr>
      <tr><td align="center" style="padding:20px 28px;background:#0a0a0a;border-top:1px solid #2a2a2a;border-radius:0 0 12px 12px;">
        <p style="margin:0 0 6px;font-family:${FUENTE};font-size:13px;font-weight:bold;color:#fff;">FOCUS <span style="color:${ROJO};">POWER</span> FIT</p>
        <p style="margin:0 0 6px;font-family:${FUENTE};font-size:12px;color:#a3a3a3;">WhatsApp ${escaparHtml(WHATSAPP_GIMNASIO)} · <a href="${escaparHtml(sitio)}" target="_blank" style="color:#a3a3a3;">${escaparHtml(dominio)}</a></p>
        <p style="margin:0;font-family:${FUENTE};font-size:11px;color:#8a8a8a;">Correo automático: por favor no respondas a este mensaje.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    "FOCUS POWER FIT",
    titulo,
    ...parrafos,
    codigo,
    ...detalles.map(([nombre, valor]) => `${nombre}: ${valor}`),
    ...botones.map(({ texto, url }) => `${texto}: ${url}`),
    ...notas,
    `WhatsApp ${WHATSAPP_GIMNASIO} · ${dominio}`,
    "Correo automático: por favor no respondas a este mensaje.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { html, text };
}
