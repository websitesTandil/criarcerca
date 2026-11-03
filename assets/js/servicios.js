import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, getDocs,
  query, where, orderBy
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { CATEGORIES } from "./categories.js";
import { providerCardHtml, setupModal, observeFadeIns, matchesSearch, categoriesOf, trackSearch, trackCategoryFilter } from "./directory-common.js";
import { mountPartials, categoryPageFor } from "./partials.js";

// Expuesto en window: se llama desde el onclick inline de las pastillas-link
// (ver renderCategoryFilters), que corren en el scope global, no el del módulo.
window.trackCategoryFilter = trackCategoryFilter;

mountPartials('');

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ── Estado global ──
let allProviders = [];
let currentCategory = 'todos';
let currentSearch = '';
let onlyBenefit = false;

// Cuántas tarjetas se muestran de entrada y cuántas se suman por cada click
// en "Cargar más" (174 servicios sin cortar era un scroll eterno). Se subió de
// 24 a 100 para que Google pueda rastrear la mayoría del listado sin depender
// de ese click; con el "Ver más" alcanza para no mostrar los 183 de una.
const PAGE_SIZE = 100;
let visibleCount = PAGE_SIZE;

// ── Cargar providers aprobados de Firestore ──
async function loadProviders() {
  try {
    const q = query(
      collection(db, "providers"),
      where("pendiente", "==", false),
      orderBy("fechaCreacion", "asc")
    );
    const snapshot = await getDocs(q);
    allProviders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    // ?q=<término>: llega desde "Buscar en todo el directorio" de una categoría.
    const initialQuery = new URLSearchParams(window.location.search).get('q');
    if (initialQuery) {
      document.getElementById('searchInput').value = initialQuery;
      window.filterProviders();
    } else {
      renderProviders();
    }
  } catch (err) {
    console.error("Error cargando providers:", err);
    document.getElementById('providersGrid').innerHTML = `
      <div class="loading-state" style="grid-column:1/-1">
        <p>Error al cargar los servicios. Recargá la página.</p>
      </div>`;
  }
}

// ── Render ──
function renderProviders() {
  const grid = document.getElementById('providersGrid');
  const empty = document.getElementById('emptyState');
  const comingSoon = document.getElementById('comingSoon');
  const count = document.getElementById('providerCount');

  if (allProviders.length === 0) {
    grid.innerHTML = '';
    empty.style.display = 'none';
    comingSoon.style.display = 'block';
    count.textContent = '0 servicios';
    return;
  }

  const filtered = allProviders.filter(p => {
    const matchCat = currentCategory === 'todos' || categoriesOf(p).includes(currentCategory);
    const matchBenefit = !onlyBenefit || !!p.beneficio;
    return matchCat && matchBenefit && matchesSearch(p, currentSearch);
  });

  count.textContent = `${filtered.length} servicio${filtered.length !== 1 ? 's' : ''}`;
  comingSoon.style.display = 'none';

  if (filtered.length === 0) {
    grid.innerHTML = '';
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';
  const context = currentCategory !== 'todos' ? currentCategory : undefined;
  const visible = filtered.slice(0, visibleCount);
  grid.innerHTML = visible.map(p => providerCardHtml(p, context)).join('');
  renderLoadMoreButton(filtered.length);

  setTimeout(() => {
    document.querySelectorAll('.fade-in').forEach(el => el.classList.add('visible'));
  }, 50);
}

// "Cargar más" debajo de la grilla, solo si quedan servicios sin mostrar.
function renderLoadMoreButton(totalCount) {
  let btn = document.getElementById('loadMoreBtn');
  if (visibleCount >= totalCount) {
    if (btn) btn.remove();
    return;
  }
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'loadMoreBtn';
    btn.className = 'load-more-btn';
    btn.onclick = window.loadMoreProviders;
    document.getElementById('providersGrid').insertAdjacentElement('afterend', btn);
  }
  btn.textContent = `Ver más servicios (${totalCount - visibleCount} más)`;
}

window.loadMoreProviders = function() {
  visibleCount += PAGE_SIZE;
  renderProviders();
};

// Las categorías con página propia en /categorias/ son links a esa página; las
// que no la tienen (hoy solo "Otros") filtran en el lugar. También arma un
// <select> con las mismas opciones para mobile (igual que en categoria.js /
// partials.js): las pastillas se esconden ahí y se ve el select en su lugar.
function renderCategoryFilters() {
  const wrap = document.getElementById('categoryFilters');
  const items = CATEGORIES.map(c => ({
    value: c.value,
    label: `${c.emoji} ${c.label}`,
    page: categoryPageFor(c.value),
  }));

  // Las que navegan (tienen página propia) registran el click antes de salir
  // de la página; las que filtran en el lugar ya se registran en setCategory.
  wrap.insertAdjacentHTML('beforeend',
    items.map(it => it.page
      ? `<a class="filter-btn" href="categorias/${it.page}" onclick="trackCategoryFilter('${it.value}','servicios')">${it.label}</a>`
      : `<button class="filter-btn" onclick="setCategory('${it.value}', this)">${it.label}</button>`
    ).join('')
  );

  const selectOptions = [`<option value="#todos" data-cat="todos" selected>Todos</option>`]
    .concat(items.map(it => `<option value="${it.page ? 'categorias/' + it.page : '#' + it.value}" data-cat="${it.value}">${it.label}</option>`))
    .join('');
  wrap.insertAdjacentHTML('afterend', `
    <span class="select-label">Seleccioná la categoría</span>
    <select class="category-filters-select" aria-label="Categoría" onchange="setCategoryFromSelect(this)">
      ${selectOptions}
    </select>`);
}

window.setCategoryFromSelect = function(select) {
  const value = select.value;
  if (value.startsWith('#')) {
    window.setCategory(value.slice(1));
  } else {
    trackCategoryFilter(select.options[select.selectedIndex].dataset.cat, 'servicios');
    window.location.href = value;
  }
};

// ── Modal + tracking (compartido con las páginas de categoría) ──
setupModal(id => allProviders.find(x => x.id === id), 'listado', () => currentCategory !== 'todos' ? currentCategory : undefined);

window.setCategory = function(cat, btn) {
  currentCategory = cat;
  onlyBenefit = false;
  visibleCount = PAGE_SIZE;
  trackCategoryFilter(cat, 'servicios');
  document.getElementById('benefitFilterBtn').classList.remove('active');
  document.querySelectorAll('#categoryFilters .filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const select = document.querySelector('.category-filters-select');
  if (select) select.value = `#${cat}`;
  history.replaceState(null, '', cat === 'todos' ? window.location.pathname : '?cat=' + encodeURIComponent(cat));
  renderProviders();
};

window.toggleBenefitFilter = function() {
  onlyBenefit = !onlyBenefit;
  visibleCount = PAGE_SIZE;
  document.getElementById('benefitFilterBtn').classList.toggle('active', onlyBenefit);
  renderProviders();
};

window.filterProviders = function() {
  currentSearch = document.getElementById('searchInput').value;
  // Con un término escrito se busca en todo el directorio: se limpian la
  // categoría y el filtro de beneficio para no dar "sin resultados" de más.
  if (currentSearch.trim() && (currentCategory !== 'todos' || onlyBenefit)) {
    window.setCategory('todos', document.querySelector('#categoryFilters button.filter-btn'));
  }
  visibleCount = PAGE_SIZE;
  renderProviders();
  const resultados = allProviders.filter(p => matchesSearch(p, currentSearch)).length;
  trackSearch(currentSearch, resultados, 'servicios', { immediate: true });
};

// ── Search con Enter ──
document.getElementById('searchInput').addEventListener('keyup', e => {
  if (e.key === 'Enter') window.filterProviders();
});

// ── Pintar filtros de categoría ──
renderCategoryFilters();

// ── Leer ?cat= al cargar ──
// Los links viejos (?cat=ninieras, etc.) redirigen a la página de esa categoría;
// para las que filtran en el lugar (hoy "Otros") se deja el filtro activo.
(function() {
  const cat = new URLSearchParams(window.location.search).get('cat');
  if (!cat) return;

  const page = categoryPageFor(cat);
  if (page) {
    window.location.replace(`categorias/${page}`);
    return;
  }

  document.querySelectorAll('#categoryFilters button.filter-btn').forEach(btn => {
    const onclick = btn.getAttribute('onclick') || '';
    if (onclick.includes(`'${cat}'`)) {
      currentCategory = cat;
      document.querySelectorAll('#categoryFilters .filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const select = document.querySelector('.category-filters-select');
      if (select) select.value = `#${cat}`;
    }
  });
})();

// ── Scroll animations ──
observeFadeIns();

// ── Init ──
loadProviders();
