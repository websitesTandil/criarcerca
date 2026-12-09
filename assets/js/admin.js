import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, getDocs, doc,
  addDoc, updateDoc, deleteDoc,
  query, where, orderBy
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js";
import { firebaseConfig, cloudinaryConfig } from "./config.js";
import { CATEGORIES, categoryLabel } from "./categories.js";
import { subcategoriesFor, subcategoryLabel } from "./subcategories.js";
import { createMultiSelect } from "./multiselect.js";
import { escapeHtml } from "./directory-common.js";
import { initLibrosAdmin, loadLibros } from "./admin-libros.js";
import { initRegalosNavidadAdmin, loadRegalosNavidad } from "./admin-regalos-navidad.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
initLibrosAdmin(db);
initRegalosNavidadAdmin(db, cloudinaryConfig);

// Cualquier cuenta de Google puede autenticarse con signInWithPopup; esta
// lista es quién además queda habilitado a usar el panel. No sustituye a las
// reglas de seguridad de Firestore (esas son la protección real contra
// alguien que escriba directo a la base sin pasar por esta pantalla) — hay
// que revisar también ahí que las reglas chequeen este mismo email.
const ADMIN_EMAILS = ['andreatoyos@gmail.com'];

// ── Selector de categorías del modal (elegís una o más de una vez) ──
const editCategoriaSelect = createMultiSelect(document.getElementById('editCategoriaSelect'), CATEGORIES, {
  placeholder: 'Seleccioná una o más categorías',
  onChange: () => updateEditSubcategoriaVisibility()
});

// ── "+ 2 categorías" junto al badge, si además aparece en otras ──
function extraCategoriasSuffix(extra) {
  return extra && extra.length > 0 ? ` +${extra.map(categoryLabel).join(', ')}` : '';
}

// ── Badge de "pidió un plan pago" en la tarjeta de solicitud ──
const PLAN_REQUEST_LABELS = { estandar: 'Quiere: Estándar', premium: 'Quiere: Premium' };
function planRequestBadge(planSolicitado) {
  const label = PLAN_REQUEST_LABELS[planSolicitado];
  return label ? `<div class="card-badge-plan">💳 ${label}</div>` : '';
}

// ── Mostrar/pintar subcategoría (fiestas) según las categorías elegidas ──
let editSubcategoriaSelect = null;
function updateEditSubcategoriaVisibility(preselect = []) {
  const categorias = editCategoriaSelect.getValue();
  const group = document.getElementById('editSubcategoriaGroup');
  const options = subcategoriesFor('fiestas');

  if (!categorias.includes('fiestas') || options.length === 0) {
    group.style.display = 'none';
    return;
  }

  group.style.display = 'block';
  if (!editSubcategoriaSelect) {
    editSubcategoriaSelect = createMultiSelect(document.getElementById('editSubcategoriaSelect'), options, {
      placeholder: 'Seleccioná una o más opciones'
    });
  }
  if (preselect.length > 0) editSubcategoriaSelect.setValue(preselect);
}

let currentEditId = null;
let currentEditCollection = null;
let isApproving = false;
let currentGaleria = [];
let currentPlanDesde = '';

// ── Mostrar/ocultar campos exclusivos de Premium (galería + descripción extendida) ──
window.updateEditPlanVisibility = function() {
  const isPremium = document.getElementById('editPlan').value === 'premium';
  document.getElementById('editPremiumGroup').style.display = isPremium ? 'block' : 'none';
  document.getElementById('editGaleriaGroup').style.display = isPremium ? 'block' : 'none';
};

function renderGaleriaPreview() {
  document.getElementById('galeriaPreview').innerHTML = currentGaleria.map((url, i) => `
    <div class="galeria-thumb">
      <img src="${url}" alt="Foto ${i + 1}" />
      <button type="button" onclick="removeGaleriaImage(${i})">✕</button>
    </div>
  `).join('');
}

window.removeGaleriaImage = function(i) {
  currentGaleria.splice(i, 1);
  renderGaleriaPreview();
};

window.handleGaleriaSelect = async function(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (files.length === 0) return;

  const disponibles = 10 - currentGaleria.length;
  if (disponibles <= 0) {
    alert('Ya llegaste al máximo de 10 fotos.');
    return;
  }
  const aSubir = files.slice(0, disponibles);
  if (files.length > disponibles) {
    alert(`Solo se van a subir ${disponibles} foto(s) más (máximo 10 en total).`);
  }

  const progress = document.getElementById('galeriaProgress');
  const status = document.getElementById('galeriaStatus');
  const bar = document.getElementById('galeriaBarFill');
  progress.style.display = 'block';

  for (let i = 0; i < aSubir.length; i++) {
    status.textContent = `Subiendo foto ${i + 1} de ${aSubir.length}...`;
    bar.style.width = `${Math.round((i / aSubir.length) * 100)}%`;
    try {
      const url = await uploadToCloudinary(aSubir[i], () => {});
      currentGaleria.push(url);
      renderGaleriaPreview();
    } catch (err) {
      alert('Error subiendo una imagen: ' + err.message);
    }
  }
  bar.style.width = '100%';
  status.textContent = '✅ Listo';
  setTimeout(() => { progress.style.display = 'none'; }, 1200);
};

// ── Foto del negocio: subida a Cloudinary (mismo criterio que unirse.js) ──
function showEditImagePreview(url) {
  const placeholder = document.getElementById('editUploadPlaceholder');
  const preview = document.getElementById('editUploadPreview');
  if (url) {
    document.getElementById('editPreviewImg').src = url;
    placeholder.style.display = 'none';
    preview.style.display = 'flex';
  } else {
    placeholder.style.display = 'flex';
    preview.style.display = 'none';
  }
}

window.removeEditImage = function(e) {
  e.stopPropagation();
  document.getElementById('editImage').value = '';
  document.getElementById('editImageInput').value = '';
  showEditImagePreview('');
};

function uploadToCloudinary(file, onProgress) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cloudinaryConfig.preset);

  const xhr = new XMLHttpRequest();
  xhr.upload.onprogress = e => {
    if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
  };

  return new Promise((resolve, reject) => {
    xhr.onload = () => {
      if (xhr.status === 200) {
        resolve(JSON.parse(xhr.responseText).secure_url);
      } else {
        reject(new Error('Error al subir la imagen'));
      }
    };
    xhr.onerror = () => reject(new Error('Error de conexión'));
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloud}/image/upload`);
    xhr.send(formData);
  });
}

window.handleEditImageSelect = async function(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    alert('La imagen no puede superar los 5MB.');
    return;
  }

  const progress = document.getElementById('editUploadProgress');
  const status = document.getElementById('editUploadStatus');
  const bar = document.getElementById('editUploadBarFill');
  progress.style.display = 'block';
  bar.style.width = '0%';
  status.textContent = 'Subiendo imagen...';

  try {
    const url = await uploadToCloudinary(file, pct => {
      bar.style.width = pct + '%';
      status.textContent = `Subiendo... ${pct}%`;
    });
    document.getElementById('editImage').value = url;
    showEditImagePreview(url);
    status.textContent = '✅ Imagen subida';
    setTimeout(() => { progress.style.display = 'none'; }, 1000);
  } catch (err) {
    alert('Error al subir la imagen: ' + err.message);
    progress.style.display = 'none';
  }
};

// ── OBSERVAR ESTADO DE AUTH ──
onAuthStateChanged(auth, (user) => {
  if (user && ADMIN_EMAILS.includes(user.email)) {
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('adminPanel').style.display = 'block';
    document.getElementById('userEmail').textContent = user.email;
    document.getElementById('loginError').style.display = 'none';
    loadSolicitudes();
    loadPublicados();
    loadLibros();
    loadRegalosNavidad();
  } else {
    if (user) {
      // Se autenticó con una cuenta de Google que no es la admin: la saca.
      document.getElementById('loginError').style.display = 'block';
      document.getElementById('loginError').textContent = 'No tenés acceso al panel de administración.';
      signOut(auth);
    }
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('adminPanel').style.display = 'none';
  }
});

// ── LOGIN CON GOOGLE ──
window.loginConGoogle = async function() {
  const btn = document.getElementById('btnGoogle');
  btn.disabled = true;
  btn.textContent = 'Conectando...';
  try {
    await signInWithPopup(auth, provider);
    // onAuthStateChanged se encarga del resto
  } catch (err) {
    document.getElementById('loginError').style.display = 'block';
    document.getElementById('loginError').textContent = 'Error al iniciar sesión: ' + err.message;
    btn.disabled = false;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg"><path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/><path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/><path d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z" fill="#FBBC05"/><path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/></svg> Ingresar con Google`;
  }
};

// ── LOGOUT ──
window.doLogout = async function() {
  await signOut(auth);
};

// ── TABS ──
window.showTab = function(tab, btn) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tabSolicitudes').style.display = tab === 'solicitudes' ? 'block' : 'none';
  document.getElementById('tabPublicados').style.display = tab === 'publicados' ? 'block' : 'none';
  document.getElementById('tabLibros').style.display = tab === 'libros' ? 'block' : 'none';
  document.getElementById('tabRegalos').style.display = tab === 'regalos' ? 'block' : 'none';
};

// ── CARGAR SOLICITUDES PENDIENTES ──
// Se guarda en memoria lo que llega de Firestore para que _aprobar lo busque
// por id, en vez de pasarlo como JSON dentro del onclick: un campo de texto
// con comillas/entidades HTML podía romper ese atributo e inyectar JS.
let solicitudesCache = [];
async function loadSolicitudes() {
  const lista = document.getElementById('listaSolicitudes');
  try {
    const q = query(collection(db, "solicitudes"), where("pendiente", "==", true));
    const snap = await getDocs(q);
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    solicitudesCache = docs;

    const badge = document.getElementById('badgeSolicitudes');
    badge.textContent = docs.length > 0 ? ` (${docs.length})` : '';

    if (docs.length === 0) {
      lista.innerHTML = '<div class="empty-msg">No hay solicitudes pendientes 🎉</div>';
      return;
    }

    lista.innerHTML = docs.map(s => `
      <div class="card" id="sol-${s.id}">
        ${s.image ? `<div class="card-thumb"><img src="${s.image}" alt="${escapeHtml(s.negocio)}" /></div>` : ''}
        <div class="card-info">
          <div class="card-badge">${categoryLabel(s.categoria)}${s.subcategoria ? ' · ' + subcategoryLabel(s.categoria, s.subcategoria) : ''}${extraCategoriasSuffix((s.categorias || []).slice(1))}</div>${planRequestBadge(s.planSolicitado)}
          <div class="card-name">${escapeHtml(s.nombre || s.negocio)}${s.negocio ? ` — ${escapeHtml(s.negocio)}` : ''}</div>
          <div class="card-meta">
            ${s.location ? `📍 ${escapeHtml(s.location)} · ` : ''}📱 ${escapeHtml(s.whatsapp)}
            ${s.instagram ? ` · 📸 ${escapeHtml(s.instagram)}` : ''}
            · 📅 ${new Date(s.fechaSolicitud).toLocaleDateString('es-AR')}
          </div>
          <div class="card-desc">${escapeHtml(s.descripcion)}</div>
          ${s.beneficio ? `<div class="card-desc">🎁 <strong>Ofrece:</strong> ${escapeHtml(s.beneficio)}</div>` : ''}
        </div>
        <div class="card-actions">
          <button class="btn-approve" onclick="window._aprobar('${s.id}')">
            ✓ Aprobar
          </button>
          <button class="btn-reject" onclick="window._rechazar('${s.id}')">
            ✕ Rechazar
          </button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    lista.innerHTML = `<div class="empty-msg">Error cargando solicitudes: ${err.message}</div>`;
  }
}

// ── CARGAR PUBLICADOS ──
let publicadosCache = [];
async function loadPublicados() {
  const lista = document.getElementById('listaPublicados');
  try {
    const q = query(collection(db, "providers"), orderBy("fechaCreacion", "desc"));
    const snap = await getDocs(q);
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    publicadosCache = docs;

    if (docs.length === 0) {
      lista.innerHTML = '<div class="empty-msg">No hay servicios publicados todavía</div>';
      return;
    }

    lista.innerHTML = docs.map(p => `
      <div class="card" id="pub-${p.id}">
        <div class="card-info">
          <div class="card-badge">${categoryLabel(p.category)}${p.subcategoria ? ' · ' + subcategoryLabel(p.category, p.subcategoria) : ''}${extraCategoriasSuffix((p.categories || []).filter(c => c !== p.category))}</div>
          <div class="card-name">${escapeHtml(p.name)}${p.negocio ? ` — ${escapeHtml(p.negocio)}` : ''}</div>
          <div class="card-meta">
            📍 ${escapeHtml(p.location)}
            ${p.whatsapp ? ` · 📱 ${escapeHtml(p.whatsapp)}` : ''}
            ${p.instagram ? ` · 📸 ${escapeHtml(p.instagram)}` : ''}
            · Orden: ${p.orden}
          </div>
          <div class="card-desc">${p.description ? escapeHtml(p.description.substring(0, 120)) + '...' : ''}</div>
        </div>
        <div class="card-actions">
          <button class="btn-edit" onclick="window._editarPublicado('${p.id}')">
            ✏️ Editar
          </button>
          <button class="btn-delete" onclick="window._eliminar('${p.id}')">
            🗑 Eliminar
          </button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    lista.innerHTML = `<div class="empty-msg">Error: ${err.message}</div>`;
  }
}

// Abre el modal de edición siempre desde arriba: la caja tiene su propio scroll
// y, si no se reinicia, reabre donde se la dejó la vez anterior.
function openEditModal() {
  const overlay = document.getElementById("editModal");
  overlay.classList.add("active");
  overlay.querySelector(".modal-edit").scrollTop = 0;
}

// ── APROBAR → abre modal pre-cargado ──
window._aprobar = function(id) {
  const data = solicitudesCache.find(s => s.id === id);
  if (!data) return;
  currentEditId = id;
  currentEditCollection = 'solicitudes';
  isApproving = true;

  document.getElementById('editModalTitle').textContent = 'Completar y publicar';
  document.getElementById('btnSaveModal').textContent = 'Publicar en el directorio ✓';
  document.getElementById('editNombre').value = data.nombre || data.negocio || '';
  document.getElementById('editNegocio').value = data.negocio || '';
  editCategoriaSelect.setValue(data.categorias && data.categorias.length > 0 ? data.categorias : [data.categoria || 'otros']);
  updateEditSubcategoriaVisibility(data.subcategorias && data.subcategorias.length > 0 ? data.subcategorias : (data.subcategoria ? [data.subcategoria] : []));
  document.getElementById('editDescripcion').value = data.descripcion || '';
  document.getElementById('editLocation').value = data.location || 'Tandil';
  document.getElementById('editWhatsapp').value = data.whatsapp || '';
  document.getElementById('editInstagram').value = data.instagram || '';
  document.getElementById('editBeneficio').value = data.beneficio || '';
  document.getElementById('editPlan').value = data.planSolicitado || 'free';
  currentPlanDesde = '';
  document.getElementById('editDescripcionExtendida').value = '';
  currentGaleria = [];
  renderGaleriaPreview();
  updateEditPlanVisibility();
  document.getElementById('editImage').value = data.image || '';
  showEditImagePreview(data.image || '');

  openEditModal();
};

// ── EDITAR PUBLICADO ──
window._editarPublicado = function(id) {
  const data = publicadosCache.find(p => p.id === id);
  if (!data) return;
  currentEditId = id;
  currentEditCollection = 'providers';
  isApproving = false;

  document.getElementById('editModalTitle').textContent = 'Editar servicio';
  document.getElementById('btnSaveModal').textContent = 'Guardar cambios';
  document.getElementById('editNombre').value = data.name || '';
  document.getElementById('editNegocio').value = data.negocio || '';
  editCategoriaSelect.setValue(data.categories && data.categories.length > 0 ? data.categories : [data.category || 'otros']);
  updateEditSubcategoriaVisibility(data.subcategorias && data.subcategorias.length > 0 ? data.subcategorias : (data.subcategoria ? [data.subcategoria] : []));
  document.getElementById('editDescripcion').value = data.description || '';
  document.getElementById('editLocation').value = data.location || '';
  document.getElementById('editWhatsapp').value = data.whatsapp || '';
  document.getElementById('editInstagram').value = data.instagram || '';
  document.getElementById('editBeneficio').value = data.beneficio || '';
  document.getElementById('editPlan').value = data.plan || 'free';
  currentPlanDesde = data.planDesde || '';
  document.getElementById('editDescripcionExtendida').value = data.descripcionExtendida || '';
  currentGaleria = Array.isArray(data.galeria) ? [...data.galeria] : [];
  renderGaleriaPreview();
  updateEditPlanVisibility();
  document.getElementById('editImage').value = data.image || '';
  showEditImagePreview(data.image || '');
  openEditModal();
};

// ── GUARDAR MODAL ──
window.saveModal = async function() {
  const whatsapp = document.getElementById('editWhatsapp').value.trim();
  const instagram = document.getElementById('editInstagram').value.trim();

  if (whatsapp && !/^\+?\d+$/.test(whatsapp)) {
    alert('El WhatsApp debe tener solo números, sin espacios ni guiones (ej: 2494123456). Si es un número de otro país, escribilo con + adelante, ej: +17864980281.');
    return;
  }

  if (/\s/.test(instagram)) {
    alert('El usuario de Instagram no puede tener espacios (ej: @tunombre).');
    return;
  }

  const btn = document.getElementById('btnSaveModal');
  btn.disabled = true;
  btn.textContent = 'Guardando...';

  // planDesde: cuándo se activó el plan pago. Ordena los destacados (primero el
  // que se activó antes). Pasar de Estándar a Premium conserva la fecha; volver a
  // Free la borra.
  const plan = document.getElementById('editPlan').value;
  const isPaid = plan === 'estandar' || plan === 'premium';
  const planDesde = isPaid ? (currentPlanDesde || new Date().toISOString()) : '';

  const categories = editCategoriaSelect.getValue();
  const subcategorias = categories.includes('fiestas') && editSubcategoriaSelect
    ? editSubcategoriaSelect.getValue()
    : [];

  if (categories.length === 0) {
    alert('Elegí al menos una categoría.');
    btn.disabled = false;
    btn.textContent = isApproving ? 'Publicar en el directorio ✓' : 'Guardar cambios';
    return;
  }

  const providerData = {
    name: document.getElementById('editNombre').value.trim(),
    negocio: document.getElementById('editNegocio').value.trim(),
    category: categories[0],
    categories,
    subcategoria: subcategorias[0] || '',
    subcategorias,
    description: document.getElementById('editDescripcion').value.trim(),
    location: document.getElementById('editLocation').value.trim(),
    whatsapp,
    instagram,
    beneficio: document.getElementById('editBeneficio').value.trim(),
    plan,
    planDesde,
    descripcionExtendida: document.getElementById('editDescripcionExtendida').value.trim(),
    galeria: currentGaleria,
    image: document.getElementById('editImage').value.trim(),
    color: 'color-1',
    pendiente: false,
    fechaCreacion: isApproving ? new Date().toISOString() : undefined
  };
  if (!isApproving) delete providerData.fechaCreacion;

  try {
    if (isApproving) {
      await addDoc(collection(db, "providers"), providerData);
      await deleteDoc(doc(db, "solicitudes", currentEditId));
      await loadSolicitudes();
      await loadPublicados();
    } else {
      await updateDoc(doc(db, "providers", currentEditId), providerData);
      await loadPublicados();
    }
    closeEditModal();
  } catch (err) {
    alert('Error guardando: ' + err.message);
  }

  btn.disabled = false;
};

// ── RECHAZAR SOLICITUD ──
window._rechazar = async function(id) {
  if (!confirm('¿Rechazar y eliminar esta solicitud?')) return;
  try {
    await deleteDoc(doc(db, "solicitudes", id));
    await loadSolicitudes();
  } catch (err) {
    alert('Error: ' + err.message);
  }
};

// ── ELIMINAR PUBLICADO ──
window._eliminar = async function(id) {
  if (!confirm('¿Eliminar este servicio del directorio? Esta acción no se puede deshacer.')) return;
  try {
    await deleteDoc(doc(db, "providers", id));
    await loadPublicados();
  } catch (err) {
    alert('Error: ' + err.message);
  }
};

window.closeEditModal = function() {
  document.getElementById('editModal').classList.remove('active');
  currentEditId = null;
  currentEditCollection = null;
  isApproving = false;
  currentGaleria = [];
  currentPlanDesde = '';
  document.getElementById('btnSaveModal').disabled = false;
  document.getElementById('editUploadProgress').style.display = 'none';
};
