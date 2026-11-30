import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, getDocs, query, where
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { mountPartials } from "./partials.js";
import {
  EDADES, publicoTexto, esCrianza, estadoLibroTexto, modalidadTexto, instagramHandle,
  instagramUrl, whatsappUrl, esVisiblePublico, fotoUrl, escapeHtml
} from "./libros-common.js";

mountPartials('');

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const $ = id => document.getElementById(id);

let libros = [];
let filtroEdad = 'todas';
let filtroModalidad = 'todas';

// ── Filtros ──
// "Para quién": edades de los infantiles + los de crianza (para madres y padres).
const OPC_EDAD = [
  { value: 'todas', label: 'Todos' },
  ...EDADES.filter(e => e.value !== 'no_aplica'),
  { value: 'crianza', label: '👪 Crianza' },
];
const OPC_MODALIDAD = [
  { value: 'todas', label: 'Todo' },
  { value: 'vender', label: '💰 En venta' },
  { value: 'regalar', label: '🎁 De regalo' },
  { value: 'canje', label: '🔄 Para canje' },
];

function renderFiltro(container, opciones, getActual, setActual) {
  const pintar = () => {
    container.innerHTML = opciones.map(o =>
      `<button class="filter-btn${o.value === getActual() ? ' active' : ''}" data-v="${o.value}">${o.label}</button>`
    ).join('');
  };
  container.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    setActual(b.dataset.v);
    pintar();
    render();
  });
  pintar();
}
renderFiltro($('filtroEdad'), OPC_EDAD, () => filtroEdad, v => { filtroEdad = v; });
renderFiltro($('filtroModalidad'), OPC_MODALIDAD, () => filtroModalidad, v => { filtroModalidad = v; });

function pasaFiltros(l) {
  // "No aplica" (todas las edades) y los infantiles sin edad aparecen en cualquier filtro de edad.
  let okEdad = true;
  if (filtroEdad === 'crianza') okEdad = esCrianza(l);
  else if (filtroEdad !== 'todas') okEdad = !esCrianza(l) && (!l.edad || l.edad === filtroEdad || l.edad === 'no_aplica');
  let okMod = true;
  if (filtroModalidad === 'vender') okMod = l.modalidad === 'vender';
  if (filtroModalidad === 'regalar') okMod = l.modalidad === 'regalar';
  if (filtroModalidad === 'canje') okMod = l.modalidad === 'canje' || !!l.aceptaCanje;
  return okEdad && okMod;
}

// ── Carga ──
async function cargar() {
  try {
    // Las reglas solo permiten leer publicados / encontró familia, así que la
    // consulta tiene que pedir exactamente eso. Se ordena acá (sin índice).
    const q = query(collection(db, 'libros'), where('estado', 'in', ['publicado', 'encontro_familia']));
    const snap = await getDocs(q);
    const ahora = new Date();
    libros = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(l => esVisiblePublico(l, ahora))
      .sort((a, b) => {
        // Disponibles primero (los más nuevos arriba); después los que encontraron familia.
        if (a.estado !== b.estado) return a.estado === 'publicado' ? -1 : 1;
        return String(b.fechaPublicacion || '').localeCompare(String(a.fechaPublicacion || ''));
      });
    render();
  } catch (err) {
    console.error('Error cargando libros:', err);
    $('librosGrid').innerHTML = `<div class="loading-state" style="grid-column:1/-1"><p>No pudimos cargar los libros. Recargá la página.</p></div>`;
    $('librosCount').textContent = '';
  }
}

// ── Render ──
function badgeHtml(l) {
  const clase = l.modalidad === 'regalar' ? 'regalo' : l.modalidad === 'canje' ? 'canje' : '';
  return `<span class="libro-badge ${clase}">${escapeHtml(modalidadTexto(l))}</span>`;
}

function cardHtml(l) {
  const encontro = l.estado === 'encontro_familia';
  const img = l.fotos && l.fotos[0] ? fotoUrl(l.fotos[0], 400) : '';
  return `
    <${encontro ? 'div' : 'button type="button"'} class="libro-card${encontro ? ' encontro' : ''}" data-id="${l.id}">
      <div class="libro-card-img">
        ${img ? `<img src="${img}" alt="${escapeHtml(l.titulo)}" loading="lazy" />` : ''}
        ${encontro
          ? '<div class="libro-sello"><span>¡Ya encontró<br>nueva familia! 💛</span></div>'
          : badgeHtml(l)}
      </div>
      <div class="libro-card-body">
        <h3>${escapeHtml(l.titulo)}</h3>
        ${l.autor ? `<div class="libro-autor">${escapeHtml(l.autor)}</div>` : ''}
        <div class="libro-meta">
          <span>${publicoTexto(l)}</span>
          ${!encontro && l.aceptaCanje && l.modalidad !== 'canje' ? '<span>+ acepta canje</span>' : ''}
        </div>
      </div>
    </${encontro ? 'div' : 'button'}>`;
}

function render() {
  const grid = $('librosGrid');
  const visibles = libros.filter(pasaFiltros);
  const disponibles = libros.filter(l => l.estado === 'publicado').length;
  $('librosCount').textContent = disponibles === 1 ? '1 libro disponible' : `${disponibles} libros disponibles`;

  if (libros.length === 0) {
    grid.innerHTML = `
      <div class="libros-vacio">
        <div class="icon">📚</div>
        <h3>Recién arrancamos</h3>
        <p>¿Tenés libros infantiles que en tu casa ya nadie lee? Sumá los tuyos y sé de las primeras familias en compartir.</p>
        <a href="publicar-libros.html">Sumá tus libros</a>
      </div>`;
    return;
  }
  if (visibles.length === 0) {
    grid.innerHTML = `
      <div class="libros-vacio">
        <div class="icon">🔍</div>
        <h3>Por ahora no hay libros con ese filtro</h3>
        <p>Probá con otro filtro, o volvé en unos días: se suman libros nuevos.</p>
        <a href="publicar-libros.html">Sumá los tuyos</a>
      </div>`;
    return;
  }
  grid.innerHTML = visibles.map(cardHtml).join('');
}

// ── Modal ──
function track(evento, l, extra = {}) {
  if (typeof gtag === 'function') gtag('event', evento, { libro_titulo: l.titulo, libro_modalidad: l.modalidad, ...extra });
}

function abrirModal(id) {
  const l = libros.find(x => x.id === id);
  if (!l || l.estado !== 'publicado') return;
  track('libro_ver', l);

  const fotos = (l.fotos || []).map(u => fotoUrl(u, 900));
  const main = $('libroModalImg');
  main.src = fotos[0] || '';
  main.alt = l.titulo;
  $('libroModalThumbs').innerHTML = fotos.length > 1
    ? fotos.map((u, i) => `<img src="${fotoUrl(l.fotos[i], 120)}" data-full="${u}" class="${i === 0 ? 'active' : ''}" alt="Foto ${i + 1}" />`).join('')
    : '';
  $('libroModalThumbs').style.display = fotos.length > 1 ? 'flex' : 'none';

  $('libroModalCat').textContent = esCrianza(l) ? 'Libro de crianza' : publicoTexto(l);
  $('libroModalTitulo').textContent = l.titulo;
  const autor = $('libroModalAutor');
  autor.textContent = l.autor || '';
  autor.style.display = l.autor ? 'block' : 'none';
  $('libroModalPrecio').textContent =
    l.modalidad === 'vender' ? modalidadTexto(l)
    : l.modalidad === 'regalar' ? '🎁 Se regala'
    : '🔄 Solo para canje';

  $('libroModalInfo').innerHTML = `
    ${l.detalle ? `<div class="libro-modal-detalle">📝 ${escapeHtml(l.detalle)}</div>` : ''}
    <div class="modal-info-row"><span class="label">Estado</span><span>${escapeHtml(estadoLibroTexto(l.estadoLibro))}</span></div>
    ${l.aceptaCanje && l.modalidad !== 'canje' ? '<div class="modal-info-row"><span class="label">Canje</span><span>También acepta canje</span></div>' : ''}
    <div class="modal-info-row"><span class="label">Dueño/a</span><span>${escapeHtml(l.nombre)}${l.zona ? ' · ' + escapeHtml(l.zona) : ''}</span></div>`;

  const btns = [];
  if (l.whatsapp) {
    btns.push(`<a class="modal-contact-btn" target="_blank" rel="noopener" data-canal="whatsapp" href="${whatsappUrl(l.whatsapp, l.titulo)}">Escribir por WhatsApp</a>`);
  }
  if (l.instagram) {
    btns.push(`<a class="modal-contact-btn ${l.whatsapp ? 'libro-btn-ig' : ''}" target="_blank" rel="noopener" data-canal="instagram" href="${instagramUrl(l.instagram)}">Escribir a @${escapeHtml(instagramHandle(l.instagram))}</a>`);
  }
  $('libroModalNota').textContent = (l.instagram
    ? 'Si escribís por Instagram y no te responde, puede que tu mensaje haya quedado en sus "solicitudes de mensajes"' + (l.whatsapp ? '. Probá también por WhatsApp. ' : '. ')
    : '') + 'Los acuerdos son entre familias.';

  const cont = $('libroModalBtns');
  cont.innerHTML = btns.join('');
  cont.onclick = e => {
    const a = e.target.closest('a[data-canal]');
    if (a) track('libro_contacto', l, { canal: a.dataset.canal });
  };

  $('libroModalOverlay').classList.add('active');
  $('libroModalOverlay').querySelector('.modal').scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function cerrarModal() {
  $('libroModalOverlay').classList.remove('active');
  document.body.style.overflow = '';
}

$('libroModalThumbs').addEventListener('click', e => {
  const t = e.target.closest('img[data-full]');
  if (!t) return;
  $('libroModalImg').src = t.dataset.full;
  $('libroModalThumbs').querySelectorAll('img').forEach(i => i.classList.toggle('active', i === t));
});
$('libroModalClose').addEventListener('click', cerrarModal);
$('libroModalOverlay').addEventListener('click', e => { if (e.target.id === 'libroModalOverlay') cerrarModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarModal(); });
$('librosGrid').addEventListener('click', e => {
  const card = e.target.closest('.libro-card');
  if (card) abrirModal(card.dataset.id);
});

cargar();
