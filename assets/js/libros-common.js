// Constantes y helpers compartidos de la sección de libros
// (publicar-libros.js, libros.js y admin-libros.js).
// Los valores (claves) tienen que coincidir con los que validan las reglas de
// Firestore en /libros (edad, estadoLibro, modalidad, estado).

import { escapeHtml, optimizedImage, whatsappNumber } from "./directory-common.js";

// Tipo de libro. Los de crianza (para madres/padres) no llevan edad.
// Libros viejos sin "tipo" se toman como infantiles.
export const TIPOS = [
  { value: 'infantil', label: 'Infantil' },
  { value: 'crianza', label: 'Crianza (para madres y padres)' },
];
export const esCrianza = l => l.tipo === 'crianza';

// "3–5 años", "Todas las edades" o "Crianza": para quién es el libro.
export function publicoTexto(l) {
  if (esCrianza(l)) return 'Crianza';
  return l.edad ? edadTexto(l.edad) : 'Infantil';
}

export const EDADES = [
  { value: '0-2', label: '0–2' },
  { value: '3-5', label: '3–5' },
  { value: '6-8', label: '6–8' },
  { value: '9-12', label: '9–12' },
  // Se guarda como 'no_aplica' (así lo validan las reglas), pero se muestra
  // igual en el formulario y en la web.
  { value: 'no_aplica', label: 'Todas las edades' },
];

export const ESTADOS_LIBRO = [
  { value: 'como_nuevo', label: 'Como nuevo' },
  { value: 'bueno', label: 'Bueno' },
  { value: 'con_uso', label: 'Con uso' },
];

export const MODALIDADES = [
  { value: 'vender', label: 'Vender' },
  { value: 'regalar', label: 'Regalar' },
  { value: 'canje', label: 'Solo canje' },
];

export const DIAS_VIGENCIA = 60;        // cuánto dura publicado un libro
export const DIAS_SELLO_FAMILIA = 7;    // cuánto se ve el sello "encontró nueva familia"
const DIA_MS = 24 * 60 * 60 * 1000;

// Texto de edad para mostrar al público ("No aplica" se lee mejor así).
export function edadTexto(edad) {
  if (edad === 'no_aplica') return 'Todas las edades';
  const e = EDADES.find(x => x.value === edad);
  return e ? `${e.label} años` : '';
}

export function estadoLibroTexto(v) {
  return ESTADOS_LIBRO.find(x => x.value === v)?.label || '';
}

export function formatPrecio(n) {
  return '$' + Number(n || 0).toLocaleString('es-AR');
}

// "$5.000", "Regalo" o "Canje": lo que se muestra en la etiqueta del libro.
export function modalidadTexto(l) {
  if (l.modalidad === 'vender') return formatPrecio(l.precio);
  if (l.modalidad === 'regalar') return 'Regalo';
  return 'Canje';
}

// Usuario de Instagram sin @, sin espacios y sin URL (si pegan el link del perfil).
export function instagramHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '');
}

export function instagramUrl(raw) {
  return `https://instagram.com/${encodeURIComponent(instagramHandle(raw))}`;
}

export function whatsappUrl(raw, titulo) {
  const msg = `Hola! Vi tu libro "${titulo}" en Criar Cerca 📚 ¿Sigue disponible?`;
  return `https://wa.me/${whatsappNumber(raw)}?text=${encodeURIComponent(msg)}`;
}

function toDate(v) {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();   // Timestamp de Firestore
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

// ¿Se muestra en la web pública? Publicados no vencidos, y los que encontraron
// familia durante unos días (sello) para que se vea que la sección funciona.
export function esVisiblePublico(l, ahora = new Date()) {
  if (l.estado === 'publicado') {
    const vence = toDate(l.fechaVence);
    return !!vence && vence > ahora;
  }
  if (l.estado === 'encontro_familia') {
    const f = toDate(l.fechaEncontro);
    return !!f && (ahora - f) < DIAS_SELLO_FAMILIA * DIA_MS;
  }
  return false;
}

export function diasRestantes(l, ahora = new Date()) {
  const vence = toDate(l.fechaVence);
  if (!vence) return null;
  return Math.ceil((vence - ahora) / DIA_MS);
}

export function fechaTexto(v) {
  const d = toDate(v);
  return d ? d.toLocaleDateString('es-AR') : '';
}

export function sumarDias(dias, desde = new Date()) {
  return new Date(desde.getTime() + dias * DIA_MS).toISOString();
}

// Miniatura cuadrada para tarjetas (Cloudinary recorta y convierte HEIC a algo
// que el navegador entienda gracias a f_auto).
export function fotoUrl(url, ancho) {
  return optimizedImage(url, ancho);
}

export { escapeHtml };
