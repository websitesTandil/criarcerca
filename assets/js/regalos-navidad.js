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

  const fotos = (r.fotos || []).map(u => fotoUrl(u, 900));
  const main = $('rnModalImg');
  main.src = fotos[0] || '';
  main.alt = r.negocio;
  $('rnModalThumbs').innerHTML = fotos.length > 1
    ? fotos.map((u, i) => `<img src="${fotoUrl(r.fotos[i], 120)}" data-full="${u}" class="${i === 0 ? 'active' : ''}" alt="Foto ${i + 1}" />`).join('')
    : '';
  $('rnModalThumbs').style.display = fotos.length > 1 ? 'flex' : 'none';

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

$('rnModalThumbs').addEventListener('click', e => {
  const t = e.target.closest('img[data-full]');
  if (!t) return;
  $('rnModalImg').src = t.dataset.full;
  $('rnModalThumbs').querySelectorAll('img').forEach(i => i.classList.toggle('active', i === t));
});
$('rnModalClose').addEventListener('click', cerrarModal);
$('rnModalOverlay').addEventListener('click', e => { if (e.target.id === 'rnModalOverlay') cerrarModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarModal(); });
$('rnGrid').addEventListener('click', e => {
  const card = e.target.closest('.rn-card');
  if (card) abrirModal(card.dataset.id);
});

cargar();
