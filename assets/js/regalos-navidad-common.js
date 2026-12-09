// Constantes y helpers compartidos de la sección de Regalos de Navidad
// (regalos-navidad.js y admin-regalos-navidad.js).

import { escapeHtml, optimizedImage, whatsappNumber } from "./directory-common.js";

// La sección (banner de la home + página) deja de mostrarse después del 25/12
// de cada año, sin que haga falta tocar nada a mano.
export function fechaFin(ahora = new Date()) {
  return new Date(ahora.getFullYear(), 11, 25, 23, 59, 59);
}
export function estaVigente(ahora = new Date()) {
  return ahora <= fechaFin(ahora);
}

export function fotoUrl(url, ancho) {
  return optimizedImage(url, ancho);
}

export function whatsappUrl(raw, negocio) {
  const msg = `Hola! Te vi en la sección de Regalos de Navidad de Criar Cerca (${negocio}) 🎄`;
  return `https://wa.me/${whatsappNumber(raw)}?text=${encodeURIComponent(msg)}`;
}

export function instagramUrl(raw) {
  return `https://instagram.com/${encodeURIComponent((raw || '').replace('@', '').trim())}`;
}

export { escapeHtml };
