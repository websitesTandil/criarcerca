// Pestaña "Regalos Navidad" del panel admin (gestion-cc.html).
// A diferencia de "Libros", acá no hay solicitud pública: Andrea elige un
// negocio ya publicado, sube las fotos que le mandaron por WhatsApp y escribe
// una línea corta (puede ser un producto, una promo, lo que sea).
import {
  collection, getDocs, addDoc, updateDoc, deleteDoc, doc
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { escapeHtml, fotoUrl } from "./regalos-navidad-common.js";

const $ = id => document.getElementById(id);
let db = null;
let cloudinaryConfig = null;
let cache = [];
let negocios = [];
let fotosForm = [];
let editandoId = null;

export function initRegalosNavidadAdmin(firestore, cfg) {
  db = firestore;
  cloudinaryConfig = cfg;
  $('rnNegocioInput').addEventListener('input', () => {
    const val = $('rnNegocioInput').value.trim().toLowerCase();
    const match = negocios.find(n => (n.name || '').trim().toLowerCase() === val);
    if (match && !$('rnWhatsapp').value.trim()) {
      $('rnWhatsapp').value = match.whatsapp || '';
    }
    if (match && !$('rnInstagram').value.trim()) {
      $('rnInstagram').value = match.instagram || '';
    }
  });
  $('rnFotosInput').addEventListener('change', handleFotosSelect);
  $('rnFotosPreview').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    fotosForm.splice(Number(b.dataset.i), 1);
    renderFotosPreview();
  });
  $('rnGuardar').addEventListener('click', guardar);
  $('rnCancelar').addEventListener('click', limpiarForm);
  $('listaRegalos').addEventListener('click', onListClick);
  cargarNegocios();
}

async function cargarNegocios() {
  const snap = await getDocs(collection(db, 'providers'));
  negocios = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
  $('rnNegociosList').innerHTML = negocios.map(n => `<option value="${escapeHtml(n.name)}">`).join('');
}

function renderFotosPreview() {
  $('rnFotosPreview').innerHTML = fotosForm.map((u, i) => `
    <div class="galeria-thumb">
      <img src="${fotoUrl(u, 160)}" alt="Foto ${i + 1}" />
      <button type="button" data-i="${i}" aria-label="Quitar foto">✕</button>
    </div>`).join('');
}

function uploadToCloudinary(file, onProgress) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cloudinaryConfig.preset);
  const xhr = new XMLHttpRequest();
  xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
  return new Promise((resolve, reject) => {
    xhr.onload = () => xhr.status === 200 ? resolve(JSON.parse(xhr.responseText).secure_url) : reject(new Error('Error al subir la imagen'));
    xhr.onerror = () => reject(new Error('Error de conexión'));
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloud}/image/upload`);
    xhr.send(formData);
  });
}

async function handleFotosSelect(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (files.length === 0) return;
  const disponibles = 10 - fotosForm.length;
  if (disponibles <= 0) { alert('Ya llegaste al máximo de 10 fotos.'); return; }
  const aSubir = files.slice(0, disponibles);
  if (files.length > disponibles) alert(`Solo se van a subir ${disponibles} foto(s) más (máximo 10 en total).`);

  const progress = $('rnFotosProgress'), status = $('rnFotosStatus'), bar = $('rnFotosBarFill');
  progress.style.display = 'block';
  for (let i = 0; i < aSubir.length; i++) {
    status.textContent = `Subiendo foto ${i + 1} de ${aSubir.length}...`;
    bar.style.width = `${Math.round((i / aSubir.length) * 100)}%`;
    try {
      const url = await uploadToCloudinary(aSubir[i], () => {});
      fotosForm.push(url);
      renderFotosPreview();
    } catch (err) {
      alert('Error subiendo una imagen: ' + err.message);
    }
  }
  bar.style.width = '100%';
  status.textContent = '✅ Listo';
  setTimeout(() => { progress.style.display = 'none'; }, 1200);
}

function limpiarForm() {
  editandoId = null;
  fotosForm = [];
  renderFotosPreview();
  $('rnNegocioInput').value = '';
  $('rnWhatsapp').value = '';
  $('rnInstagram').value = '';
  $('rnTexto').value = '';
  $('rnGuardar').textContent = 'Agregar';
  $('rnCancelar').style.display = 'none';
}

async function guardar() {
  const negocio = $('rnNegocioInput').value.trim();
  const whatsapp = $('rnWhatsapp').value.trim();
  const instagram = $('rnInstagram').value.trim();
  const texto = $('rnTexto').value.trim();
  const negocioDoc = negocios.find(n => (n.name || '').trim().toLowerCase() === negocio.toLowerCase());

  if (!negocio) return alert('Escribí el nombre del negocio.');
  if (!whatsapp) return alert('Completá el WhatsApp.');
  if (fotosForm.length === 0) return alert('Subí al menos una foto.');
  if (!texto) return alert('Escribí el texto corto.');

  const btn = $('rnGuardar');
  btn.disabled = true;
  try {
    if (editandoId) {
      await updateDoc(doc(db, 'regalosNavidad', editandoId), { negocio, whatsapp, instagram, texto, fotos: fotosForm });
    } else {
      await addDoc(collection(db, 'regalosNavidad'), {
        negocio,
        negocioId: negocioDoc ? negocioDoc.id : null,
        whatsapp,
        instagram,
        texto,
        fotos: fotosForm,
        fechaCreacion: new Date().toISOString(),
      });
    }
    limpiarForm();
    await loadRegalosNavidad();
  } catch (err) {
    alert('Error guardando: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

export async function loadRegalosNavidad() {
  const lista = $('listaRegalos');
  try {
    const snap = await getDocs(collection(db, 'regalosNavidad'));
    cache = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.fechaCreacion || '').localeCompare(String(b.fechaCreacion || '')));
    render();
  } catch (err) {
    lista.innerHTML = `<div class="empty-msg">Error cargando: ${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const lista = $('listaRegalos');
  if (cache.length === 0) {
    lista.innerHTML = '<div class="empty-msg">Todavía no cargaste ninguno</div>';
    return;
  }
  lista.innerHTML = cache.map(r => `
    <div class="card" id="rn-${r.id}">
      ${r.fotos && r.fotos[0] ? `<div class="card-thumb"><img src="${fotoUrl(r.fotos[0], 160)}" alt="${escapeHtml(r.negocio)}" /></div>` : ''}
      <div class="card-info">
        <div class="card-name">${escapeHtml(r.negocio)}</div>
        <div class="card-meta">${(r.fotos || []).length} foto${(r.fotos || []).length === 1 ? '' : 's'}</div>
        <div class="card-desc">${escapeHtml(r.texto)}</div>
      </div>
      <div class="card-actions">
        <button class="btn-edit" data-accion="editar" data-id="${r.id}">✏️ Editar</button>
        <button class="btn-delete" data-accion="eliminar" data-id="${r.id}">🗑 Eliminar</button>
      </div>
    </div>`).join('');
}

function onListClick(e) {
  const btn = e.target.closest('button[data-accion]');
  if (!btn) return;
  const { accion, id } = btn.dataset;
  const r = cache.find(x => x.id === id);
  if (!r) return;

  if (accion === 'editar') {
    editandoId = id;
    fotosForm = [...(r.fotos || [])];
    renderFotosPreview();
    $('rnNegocioInput').value = r.negocio || '';
    $('rnWhatsapp').value = r.whatsapp || '';
    $('rnInstagram').value = r.instagram || '';
    $('rnTexto').value = r.texto || '';
    $('rnGuardar').textContent = 'Guardar cambios';
    $('rnCancelar').style.display = '';
    $('rnTexto').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (accion === 'eliminar') {
    if (!confirm(`¿Eliminar lo cargado para "${r.negocio}"?`)) return;
    deleteDoc(doc(db, 'regalosNavidad', id)).then(loadRegalosNavidad).catch(err => alert('Error: ' + err.message));
  }
}
