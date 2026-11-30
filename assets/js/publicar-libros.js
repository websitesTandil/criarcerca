import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, doc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { firebaseConfig, emailjsConfig, cloudinaryConfig } from "./config.js";
import { mountPartials } from "./partials.js";
import {
  EDADES, TIPOS, ESTADOS_LIBRO, MODALIDADES, publicoTexto, modalidadTexto,
  instagramHandle, escapeHtml
} from "./libros-common.js";

mountPartials('');

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
try { emailjs.init(emailjsConfig.publicKey); } catch (e) { /* sin mail no se rompe nada */ }

const MAX_FOTOS = 3;
const MAX_MB = 10;
const $ = id => document.getElementById(id);

// ── Estado ──
// libros: los que ya se "agregaron" a la lista. borrador: el que se está cargando.
let libros = [];
const borradorVacio = () => ({
  titulo: '', autor: '', detalle: '', tipo: '', edad: '', estadoLibro: '', modalidad: '',
  precio: '', aceptaCanje: false, fotos: []   // fotos: [{ file, preview }]
});
let borrador = borradorVacio();

// ── Chips (tipo / edad / estado / modalidad) ──
function renderChips(container, opciones, campo) {
  container.innerHTML = opciones.map(o =>
    `<button type="button" class="lf-chip" data-value="${o.value}">${o.label}</button>`
  ).join('');
  container.addEventListener('click', e => {
    const btn = e.target.closest('.lf-chip');
    if (!btn) return;
    // La edad es opcional: tocar la opción ya elegida la desmarca.
    borrador[campo] = (campo === 'edad' && borrador.edad === btn.dataset.value) ? '' : btn.dataset.value;
    pintarChips();
    if (campo === 'modalidad') actualizarModalidad();
    if (campo === 'tipo') actualizarTipo();
    limpiarError('lfErrorLibro');
  });
}
renderChips($('lfTipo'), TIPOS, 'tipo');
renderChips($('lfEdad'), EDADES, 'edad');
renderChips($('lfEstado'), ESTADOS_LIBRO, 'estadoLibro');
renderChips($('lfModalidad'), MODALIDADES, 'modalidad');

function pintarChips() {
  document.querySelectorAll('.lf-chips').forEach(g => {
    const campo = g.dataset.campo;
    g.querySelectorAll('.lf-chip').forEach(c =>
      c.classList.toggle('active', c.dataset.value === borrador[campo]));
  });
}

function actualizarModalidad() {
  $('lfPrecioGroup').style.display = borrador.modalidad === 'vender' ? 'block' : 'none';
  // "También acepto canje" no tiene sentido si ya es "Solo canje".
  const muestraCanje = borrador.modalidad === 'vender' || borrador.modalidad === 'regalar';
  $('lfCanjeGroup').style.display = muestraCanje ? 'flex' : 'none';
  if (!muestraCanje) { borrador.aceptaCanje = false; $('lfAceptaCanje').checked = false; }
}

// Los libros de crianza no llevan edad.
function actualizarTipo() {
  const crianza = borrador.tipo === 'crianza';
  $('lfEdadGroup').style.display = crianza ? 'none' : 'block';
  if (crianza && borrador.edad) { borrador.edad = ''; pintarChips(); }
}

// ── Fotos ──
function renderFotos() {
  const cont = $('lfFotos');
  const thumbs = borrador.fotos.map((f, i) => `
    <div class="lf-foto">
      <img src="${f.preview}" alt="Foto ${i + 1}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'📷',className:'lf-foto-fallback'}))" />
      <button type="button" class="lf-foto-quitar" data-i="${i}" aria-label="Quitar foto">✕</button>
    </div>`).join('');
  const agregar = borrador.fotos.length < MAX_FOTOS
    ? `<button type="button" class="lf-foto-add" id="lfFotoAdd" aria-label="Agregar foto">📷<span>Agregar</span></button>`
    : '';
  cont.innerHTML = thumbs + agregar;
}

$('lfFotos').addEventListener('click', e => {
  const quitar = e.target.closest('.lf-foto-quitar');
  if (quitar) {
    const [f] = borrador.fotos.splice(Number(quitar.dataset.i), 1);
    URL.revokeObjectURL(f.preview);
    renderFotos();
    return;
  }
  if (e.target.closest('#lfFotoAdd')) $('lfFotoInput').click();
});

$('lfFotoInput').addEventListener('change', e => {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  for (const file of files) {
    if (borrador.fotos.length >= MAX_FOTOS) break;
    if (file.size > MAX_MB * 1024 * 1024) {
      mostrarError('lfErrorLibro', `Cada foto puede pesar hasta ${MAX_MB} MB.`);
      continue;
    }
    borrador.fotos.push({ file, preview: URL.createObjectURL(file) });
  }
  limpiarError('lfErrorLibro');
  renderFotos();
});

// ── Inputs de texto del borrador ──
$('lfTitulo').addEventListener('input', e => { borrador.titulo = e.target.value; limpiarError('lfErrorLibro'); });
$('lfAutor').addEventListener('input', e => { borrador.autor = e.target.value; });
$('lfDetalle').addEventListener('input', e => { borrador.detalle = e.target.value; });
$('lfPrecio').addEventListener('input', e => { borrador.precio = e.target.value; limpiarError('lfErrorLibro'); });
$('lfAceptaCanje').addEventListener('change', e => { borrador.aceptaCanje = e.target.checked; });

function cargarBorradorEnForm() {
  $('lfTitulo').value = borrador.titulo;
  $('lfAutor').value = borrador.autor;
  $('lfDetalle').value = borrador.detalle;
  $('lfPrecio').value = borrador.precio;
  $('lfAceptaCanje').checked = borrador.aceptaCanje;
  pintarChips();
  actualizarModalidad();
  actualizarTipo();
  renderFotos();
}

function borradorTieneDatos() {
  const b = borrador;
  return !!(b.titulo.trim() || b.autor.trim() || b.detalle.trim() || b.tipo || b.edad || b.estadoLibro || b.modalidad || b.fotos.length);
}

// Devuelve un texto de error o '' si el libro está completo.
function validarBorrador() {
  const b = borrador;
  if (b.fotos.length === 0) return 'Sumá al menos una foto del libro.';
  if (!b.titulo.trim()) return 'Escribí el título del libro.';
  if (!b.tipo) return 'Elegí si es un libro infantil o de crianza.';
  if (!b.estadoLibro) return 'Elegí en qué estado está.';
  if (!b.modalidad) return 'Elegí si lo vendés, lo regalás o lo canjeás.';
  if (b.modalidad === 'vender') {
    const p = Number(b.precio);
    if (!Number.isFinite(p) || p <= 0 || p >= 1000000) return 'Poné el precio (solo números, ej: 5000).';
  }
  return '';
}

function agregarBorradorALista() {
  const err = validarBorrador();
  if (err) { mostrarError('lfErrorLibro', err); return false; }
  libros.push(borrador);
  borrador = borradorVacio();
  $('lfNuevoTitle').textContent = 'Nuevo libro';
  cargarBorradorEnForm();
  renderLista();
  return true;
}

$('lfAgregar').addEventListener('click', () => {
  if (agregarBorradorALista()) {
    $('lfNuevo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// ── Lista de libros ya agregados ──
function renderLista() {
  $('lfCount').textContent = `(${libros.length})`;
  $('lfLista').innerHTML = libros.map((l, i) => `
    <div class="lf-item">
      <img class="lf-item-img" src="${l.fotos[0].preview}" alt="" onerror="this.style.visibility='hidden'" />
      <div class="lf-item-info">
        <div class="lf-item-titulo">${escapeHtml(l.titulo)}</div>
        ${l.autor.trim() ? `<div class="lf-item-autor">${escapeHtml(l.autor)}</div>` : ''}
        <div class="lf-item-tags">
          <span class="lf-tag">${publicoTexto(l)}</span>
          <span class="lf-tag lf-tag-precio">${modalidadTexto({ ...l, precio: Number(l.precio) })}</span>
          ${l.aceptaCanje ? '<span class="lf-tag">+ canje</span>' : ''}
        </div>
      </div>
      <button type="button" class="lf-item-btn" data-editar="${i}" aria-label="Editar">✏️</button>
      <button type="button" class="lf-item-btn" data-quitar="${i}" aria-label="Quitar">🗑</button>
    </div>`).join('');
  const n = libros.length + (borradorTieneDatos() ? 1 : 0);
  $('lfEnviar').textContent = n > 1 ? `Enviar ${n} libros para revisión 📚` : 'Enviar para revisión 📚';
}

$('lfLista').addEventListener('click', e => {
  const editar = e.target.closest('[data-editar]');
  const quitar = e.target.closest('[data-quitar]');
  if (quitar) {
    const i = Number(quitar.dataset.quitar);
    if (!confirm(`¿Quitar "${libros[i].titulo}" de la lista?`)) return;
    libros[i].fotos.forEach(f => URL.revokeObjectURL(f.preview));
    libros.splice(i, 1);
    renderLista();
  } else if (editar) {
    if (borradorTieneDatos()) {
      mostrarError('lfErrorLibro', 'Terminá de agregar (o vaciá) el libro que estás cargando antes de editar otro.');
      $('lfNuevo').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const i = Number(editar.dataset.editar);
    borrador = libros.splice(i, 1)[0];
    $('lfNuevoTitle').textContent = 'Editando libro';
    cargarBorradorEnForm();
    renderLista();
    $('lfNuevo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// Actualiza el texto del botón de envío mientras se carga el borrador.
document.getElementById('lfNuevo').addEventListener('input', renderLista);
document.getElementById('lfNuevo').addEventListener('click', () => setTimeout(renderLista, 0));

// ── Errores ──
function mostrarError(id, msg) { const el = $(id); el.textContent = msg; el.style.display = 'block'; }
function limpiarError(id) { const el = $(id); el.textContent = ''; el.style.display = 'none'; }
['lfNombre', 'lfInstagram', 'lfWhatsapp'].forEach(id =>
  $(id).addEventListener('input', () => limpiarError('lfErrorEnvio')));
$('lfConsent').addEventListener('change', () => limpiarError('lfErrorEnvio'));

// ── Subida a Cloudinary (preset propio de libros, carpeta "libros") ──
function subirFoto(file, onProgress) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cloudinaryConfig.librosPreset);
  const xhr = new XMLHttpRequest();
  xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
  return new Promise((resolve, reject) => {
    xhr.onload = () => xhr.status === 200
      ? resolve(JSON.parse(xhr.responseText).secure_url)
      : reject(new Error('No se pudo subir una foto (' + xhr.status + ')'));
    xhr.onerror = () => reject(new Error('Error de conexión subiendo una foto'));
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloud}/image/upload`);
    xhr.send(formData);
  });
}

function grupoIdNuevo() {
  return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ── Enviar ──
$('lfEnviar').addEventListener('click', async () => {
  limpiarError('lfErrorEnvio');
  const nombre = $('lfNombre').value.trim();
  const ig = instagramHandle($('lfInstagram').value);
  const whatsapp = $('lfWhatsapp').value.trim().replace(/[\s-]/g, '');
  const zona = $('lfZona').value.trim();

  if (!nombre) return mostrarError('lfErrorEnvio', 'Completá tu nombre (paso 1).');
  if (!ig && !whatsapp) return mostrarError('lfErrorEnvio', 'Poné tu WhatsApp o tu Instagram (paso 1) para que te puedan contactar.');
  if (whatsapp && !/^\+?\d{6,15}$/.test(whatsapp)) return mostrarError('lfErrorEnvio', 'El WhatsApp tiene que tener solo números, ej: 2494123456.');
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) return mostrarError('lfErrorEnvio', 'Revisá tu usuario de Instagram (paso 1), ej: @tuusuario.');

  // Si hay un libro a medio cargar, lo sumamos (o avisamos qué le falta).
  if (borradorTieneDatos() && !agregarBorradorALista()) {
    $('lfNuevo').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return mostrarError('lfErrorEnvio', 'Al último libro le falta algo (mirá arriba).');
  }
  if (libros.length === 0) return mostrarError('lfErrorEnvio', 'Cargá al menos un libro (paso 2).');
  if (!$('lfConsent').checked) return mostrarError('lfErrorEnvio', 'Para publicar tenés que aceptar que se muestre tu contacto.');

  const btn = $('lfEnviar');
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  const progress = $('lfProgress');
  const fill = $('lfProgressFill');
  const ptext = $('lfProgressText');
  progress.style.display = 'block';

  try {
    // 1) Subir fotos (todas, en orden), con una barra de progreso total.
    const totalFotos = libros.reduce((n, l) => n + l.fotos.length, 0);
    let subidas = 0;
    const urlsPorLibro = [];
    for (let i = 0; i < libros.length; i++) {
      const urls = [];
      for (const f of libros[i].fotos) {
        ptext.textContent = `Subiendo fotos (${subidas + 1} de ${totalFotos})...`;
        const url = await subirFoto(f.file, p => {
          fill.style.width = Math.round(((subidas + p) / totalFotos) * 100) + '%';
        });
        urls.push(url);
        subidas++;
      }
      urlsPorLibro.push(urls);
    }

    // 2) Guardar todos los libros juntos (si falla uno, no se guarda ninguno).
    ptext.textContent = 'Guardando...';
    const grupoId = grupoIdNuevo();
    const batch = writeBatch(db);
    libros.forEach((l, i) => {
      const data = {
        nombre,
        titulo: l.titulo.trim(),
        tipo: l.tipo,
        estadoLibro: l.estadoLibro,
        modalidad: l.modalidad,
        aceptaCanje: !!l.aceptaCanje,
        fotos: urlsPorLibro[i],
        consentimiento: true,
        grupoId,
        estado: 'pendiente',
        fechaCreacion: serverTimestamp(),
      };
      if (whatsapp) data.whatsapp = whatsapp;
      if (ig) data.instagram = '@' + ig;
      if (zona) data.zona = zona;
      if (l.tipo === 'infantil' && l.edad) data.edad = l.edad;
      if (l.autor.trim()) data.autor = l.autor.trim();
      if (l.detalle.trim()) data.detalle = l.detalle.trim();
      if (l.modalidad === 'vender') data.precio = Math.round(Number(l.precio));
      batch.set(doc(collection(db, 'libros')), data);
    });
    await batch.commit();
    fill.style.width = '100%';

    // 3) Aviso por mail (reutiliza el template de negocios). Si falla, no importa.
    try {
      await emailjs.send(emailjsConfig.serviceId, emailjsConfig.templateId, {
        asunto: `📚 ${libros.length > 1 ? `${libros.length} libros nuevos` : 'Libro nuevo'} para revisar — ${nombre}`,
        negocio: `📚 ${libros.length} libro${libros.length > 1 ? 's' : ''} para revisar`,
        nombre,
        categoria: 'Libros',
        subcategoria: '',
        ubicacion: zona,
        whatsapp,
        instagram: ig ? '@' + ig : '',
        descripcion: libros.map(l => `• ${l.titulo.trim()} (${modalidadTexto({ ...l, precio: Number(l.precio) })})`).join('\n'),
        beneficio: '',
        planSolicitado: 'libros',
        to_email: emailjsConfig.toEmail
      });
    } catch (mailErr) {
      console.warn('Email no enviado:', mailErr);
    }

    if (typeof gtag === 'function') gtag('event', 'libro_publicado', { cantidad: libros.length });

    const n = libros.length;
    $('lfSuccessText').textContent = n > 1
      ? `Recibí tus ${n} libros. Los reviso y en 24–48 hs van a estar publicados.`
      : 'Recibí tu libro. Lo reviso y en 24–48 hs va a estar publicado.';
    $('formContent').style.display = 'none';
    $('formSuccess').style.display = 'block';
    $('formSuccess').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    console.error(err);
    progress.style.display = 'none';
    mostrarError('lfErrorEnvio', 'Hubo un error al enviar. Probá de nuevo en un rato. (' + err.message + ')');
    btn.disabled = false;
    renderLista();
  }
});

// ── Inicio ──
cargarBorradorEnForm();
renderLista();

const observer = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
}, { threshold: 0.1 });
document.querySelectorAll('.fade-in').forEach(el => observer.observe(el));
