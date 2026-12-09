import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, getDocs
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { mountPartials } from "./partials.js";
import { estaVigente, fotoUrl, whatsappUrl, instagramUrl, escapeHtml } from "./regalos-navidad-common.js";

mountPartials('');

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const $ = id => document.getElementById(id);

let regalos = [];
let fotosActuales = [];
let fotosGrandesActuales = [];
let indiceActual = 0;

function track(evento, r) {
  if (typeof gtag === 'function') gtag('event', evento, { rn_negocio: r.negocio });
}

async function cargar() {
  if (!estaVigente()) {
    $('rnCerrado').style.display = 'block';
    document.querySelector('.providers-section').style.display = 'none';
    return;
  }
  try {
    const snap = await getDocs(collection(db, 'regalosNavidad'));
    regalos = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.fechaCreacion || '').localeCompare(String(b.fechaCreacion || '')));
    render();
  } catch (err) {
    console.error('Error cargando regalos:', err);
    $('rnGrid').innerHTML = `<div class="loading-state" style="grid-column:1/-1"><p>No pudimos cargar esta sección. Recargá la página.</p></div>`;
    $('rnCount').textContent = '';
  }
}

function cardHtml(r) {
  const img = r.fotos && r.fotos[0] ? fotoUrl(r.fotos[0], 400) : '';
  return `
    <button type="button" class="rn-card" data-id="${r.id}">
      <div class="rn-card-img">
        ${img ? `<img src="${img}" alt="${escapeHtml(r.negocio)}" loading="lazy" />` : ''}
        ${r.fotos && r.fotos.length > 1 ? `<span class="rn-card-count">📷 ${r.fotos.length}</span>` : ''}
      </div>
      <div class="rn-card-body">
        <h3>${escapeHtml(r.negocio)}</h3>
        <p>${escapeHtml(r.texto)}</p>
      </div>
    </button>`;
}

function render() {
  const grid = $('rnGrid');
  $('rnCount').textContent = regalos.length === 1 ? '1 propuesta' : `${regalos.length} propuestas`;

  if (regalos.length === 0) {
    grid.innerHTML = `
      <div class="libros-vacio">
        <div class="icon">🎁</div>
        <h3>Ya vienen llegando</h3>
        <p>Estamos sumando las propuestas de los emprendimientos para esta Navidad.</p>
      </div>`;
    return;
  }
  grid.innerHTML = regalos.map(cardHtml).join('');
}

function abrirModal(id) {
  const r = regalos.find(x => x.id === id);
  if (!r) return;
  track('rn_ver', r);

  fotosActuales = (r.fotos || []).map(u => fotoUrl(u, 900));
  fotosGrandesActuales = (r.fotos || []).map(u => fotoUrl(u, 1600));
  $('rnModalImg').alt = r.negocio;
  const hayVarias = fotosActuales.length > 1;
  $('rnModalThumbs').innerHTML = hayVarias
    ? fotosActuales.map((u, i) => `<img src="${fotoUrl(r.fotos[i], 120)}" data-i="${i}" alt="Foto ${i + 1}" />`).join('')
    : '';
  $('rnModalThumbs').style.display = hayVarias ? 'flex' : 'none';
  $('rnModalPrev').style.display = hayVarias ? 'flex' : 'none';
  $('rnModalNext').style.display = hayVarias ? 'flex' : 'none';
  mostrarFoto(0);

  $('rnModalNegocio').textContent = r.negocio;
  $('rnModalTexto').textContent = r.texto;
  $('rnModalInstagram').innerHTML = r.instagram
    ? `<div class="modal-info-row"><span class="label">Instagram</span><a href="${instagramUrl(r.instagram)}" target="_blank" rel="noopener" style="color:var(--green-mid)">${escapeHtml(r.instagram)}</a></div>`
    : '';
  $('rnModalInstagram').querySelector('a')?.addEventListener('click', () => track('rn_instagram', r));

  const btn = $('rnModalContact');
  btn.href = whatsappUrl(r.whatsapp, r.negocio);
  btn.onclick = () => track('rn_contacto', r);

  $('rnModalOverlay').classList.add('active');
  $('rnModalOverlay').querySelector('.modal').scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function cerrarModal() {
  $('rnModalOverlay').classList.remove('active');
  document.body.style.overflow = '';
}

// Muestra la foto en el índice dado (con wraparound), y actualiza la miniatura
// activa, el lightbox si está abierto, y el dataset.zoom usado al ampliar.
function mostrarFoto(i) {
  if (fotosActuales.length === 0) return;
  indiceActual = (i + fotosActuales.length) % fotosActuales.length;
  const main = $('rnModalImg');
  main.src = fotosActuales[indiceActual];
  main.dataset.zoom = fotosGrandesActuales[indiceActual] || fotosActuales[indiceActual];
  $('rnModalThumbs').querySelectorAll('img').forEach((img, i2) => img.classList.toggle('active', i2 === indiceActual));
  if ($('rnLightbox').classList.contains('active')) {
    $('rnLightboxImg').src = main.dataset.zoom;
  }
}

// Permite deslizar (mouse o touch) para pasar de foto en foto. Un gesto
// mayormente horizontal de más de 40px cuenta como swipe; uno más chico o
// vertical se ignora para no interferir con el scroll del modal.
function habilitarSwipe(el) {
  let startX = 0, startY = 0, activo = false;
  el.addEventListener('pointerdown', e => { activo = true; startX = e.clientX; startY = e.clientY; });
  el.addEventListener('pointerup', e => {
    if (!activo) return;
    activo = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      el._fueSwipe = true;
      mostrarFoto(indiceActual + (dx < 0 ? 1 : -1));
    }
  });
}

$('rnModalThumbs').addEventListener('click', e => {
  const t = e.target.closest('img[data-i]');
  if (!t) return;
  mostrarFoto(Number(t.dataset.i));
});
$('rnModalClose').addEventListener('click', cerrarModal);
$('rnModalOverlay').addEventListener('click', e => { if (e.target.id === 'rnModalOverlay') cerrarModal(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('rnLightbox').classList.contains('active')) cerrarLightbox();
  else cerrarModal();
});

function abrirLightbox() {
  $('rnLightboxImg').src = $('rnModalImg').dataset.zoom || $('rnModalImg').src;
  $('rnLightboxImg').alt = $('rnModalImg').alt;
  const hayVarias = fotosActuales.length > 1;
  $('rnLightboxPrev').style.display = hayVarias ? 'flex' : 'none';
  $('rnLightboxNext').style.display = hayVarias ? 'flex' : 'none';
  $('rnLightbox').classList.add('active');
}
function cerrarLightbox() {
  $('rnLightbox').classList.remove('active');
}
$('rnModalImg').addEventListener('click', () => {
  if ($('rnModalImg')._fueSwipe) { $('rnModalImg')._fueSwipe = false; return; }
  abrirLightbox();
});
$('rnLightboxClose').addEventListener('click', cerrarLightbox);
$('rnLightbox').addEventListener('click', e => {
  if ($('rnLightbox')._fueSwipe) { $('rnLightbox')._fueSwipe = false; return; }
  if (e.target.id === 'rnLightbox') cerrarLightbox();
});
$('rnModalPrev').addEventListener('click', () => mostrarFoto(indiceActual - 1));
$('rnModalNext').addEventListener('click', () => mostrarFoto(indiceActual + 1));
$('rnLightboxPrev').addEventListener('click', () => mostrarFoto(indiceActual - 1));
$('rnLightboxNext').addEventListener('click', () => mostrarFoto(indiceActual + 1));
habilitarSwipe($('rnModalImg'));
habilitarSwipe($('rnLightbox'));
$('rnGrid').addEventListener('click', e => {
  const card = e.target.closest('.rn-card');
  if (card) abrirModal(card.dataset.id);
});

cargar();
