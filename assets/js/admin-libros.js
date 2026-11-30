// Pestaña "Libros" del panel admin (gestion-cc.html).
// Estados: pendiente → publicado → encontro_familia. Rechazar = borrar el documento.
import {
  collection, getDocs, doc, updateDoc, deleteDoc, writeBatch, deleteField
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import {
  DIAS_VIGENCIA, publicoTexto, estadoLibroTexto, modalidadTexto, instagramUrl,
  instagramHandle, diasRestantes, fechaTexto, sumarDias, esVisiblePublico,
  fotoUrl, escapeHtml, TIPOS, EDADES, ESTADOS_LIBRO, MODALIDADES
} from "./libros-common.js";

const AVISO_VENCE_DIAS = 7;
let db = null;
let cache = [];

export function initLibrosAdmin(firestore) {
  db = firestore;
  document.getElementById('tabLibros').addEventListener('click', onClick);
  initEditor();
}

// ── Carga ──
export async function loadLibros() {
  const cont = document.getElementById('tabLibrosContenido');
  try {
    const snap = await getDocs(collection(db, 'libros'));
    cache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    render();
  } catch (err) {
    cont.innerHTML = `<div class="empty-msg">Error cargando libros: ${escapeHtml(err.message)}</div>`;
  }
}

// ── Render ──
function fotosHtml(l) {
  return `<div class="lib-fotos">${(l.fotos || []).map(u =>
    `<a href="${escapeHtml(u)}" target="_blank" rel="noopener"><img src="${fotoUrl(u, 160)}" alt="" /></a>`
  ).join('')}</div>`;
}

function contactoHtml(l) {
  const partes = [];
  if (l.whatsapp) partes.push(`📱 ${escapeHtml(l.whatsapp)}`);
  if (l.instagram) partes.push(`<a href="${instagramUrl(l.instagram)}" target="_blank" rel="noopener">📸 @${escapeHtml(instagramHandle(l.instagram))}</a>`);
  if (l.zona) partes.push(`📍 ${escapeHtml(l.zona)}`);
  return partes.join(' · ');
}

function datosLibroHtml(l) {
  return `
    <div class="card-name">${escapeHtml(l.titulo)}${l.autor ? ` <span class="lib-autor">— ${escapeHtml(l.autor)}</span>` : ''}</div>
    <div class="card-meta">
      <strong>${escapeHtml(modalidadTexto(l))}</strong>${l.aceptaCanje && l.modalidad !== 'canje' ? ' (+ acepta canje)' : ''}
      · ${publicoTexto(l)} · ${escapeHtml(estadoLibroTexto(l.estadoLibro))}
    </div>
    ${l.detalle ? `<div class="card-desc" style="margin-bottom:8px">📝 ${escapeHtml(l.detalle)}</div>` : ''}`;
}

// ── Editor de libro (modal) ──
const $ = id => document.getElementById(id);
let editando = null;      // libro que se está editando
let fotosEdit = [];       // copia de sus fotos (se pueden quitar)

function opciones(select, lista) {
  select.innerHTML = lista.map(o => `<option value="${o.value}">${escapeHtml(o.label)}</option>`).join('');
}

function initEditor() {
  opciones($('leTipo'), TIPOS);
  opciones($('leEdad'), [{ value: '', label: 'Sin especificar' }, ...EDADES]);
  opciones($('leEstadoLibro'), ESTADOS_LIBRO);
  opciones($('leModalidad'), MODALIDADES);
  $('leTipo').addEventListener('change', actualizarEditor);
  $('leModalidad').addEventListener('change', actualizarEditor);
  $('leCancelar').addEventListener('click', cerrarEditor);
  $('leGuardar').addEventListener('click', guardarEditor);
  $('leFotos').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    if (fotosEdit.length <= 1) { alert('Tiene que quedar al menos una foto.'); return; }
    fotosEdit.splice(Number(b.dataset.i), 1);
    renderFotosEdit();
  });
}

function actualizarEditor() {
  $('leEdadGroup').style.display = $('leTipo').value === 'crianza' ? 'none' : 'block';
  const mod = $('leModalidad').value;
  $('lePrecioGroup').style.display = mod === 'vender' ? 'block' : 'none';
  $('leCanjeGroup').style.display = mod === 'canje' ? 'none' : 'block';
}

function renderFotosEdit() {
  $('leFotos').innerHTML = fotosEdit.map((u, i) => `
    <div class="galeria-thumb">
      <img src="${fotoUrl(u, 160)}" alt="Foto ${i + 1}" />
      <button type="button" data-i="${i}" aria-label="Quitar foto">✕</button>
    </div>`).join('');
}

function abrirEditor(l) {
  if (!l) return;
  editando = l;
  fotosEdit = [...(l.fotos || [])];
  renderFotosEdit();
  $('leTitulo').value = l.titulo || '';
  $('leAutor').value = l.autor || '';
  $('leDetalle').value = l.detalle || '';
  $('leTipo').value = l.tipo || 'infantil';
  $('leEdad').value = l.edad || '';
  $('leEstadoLibro').value = l.estadoLibro || 'bueno';
  $('leModalidad').value = l.modalidad || 'vender';
  $('lePrecio').value = l.precio || '';
  $('leAceptaCanje').checked = !!l.aceptaCanje;
  $('leNombre').value = l.nombre || '';
  $('leWhatsapp').value = l.whatsapp || '';
  $('leInstagram').value = l.instagram || '';
  $('leZona').value = l.zona || '';
  actualizarEditor();
  const overlay = $('libroEditModal');
  overlay.classList.add('active');
  overlay.querySelector('.modal-edit').scrollTop = 0;
}

function cerrarEditor() {
  $('libroEditModal').classList.remove('active');
  editando = null;
}

async function guardarEditor() {
  if (!editando) return;
  const titulo = $('leTitulo').value.trim();
  const nombre = $('leNombre').value.trim();
  const whatsapp = $('leWhatsapp').value.trim().replace(/[\s-]/g, '');
  const ig = instagramHandle($('leInstagram').value);
  const tipo = $('leTipo').value;
  const modalidad = $('leModalidad').value;
  const precio = Math.round(Number($('lePrecio').value));

  if (!titulo) return alert('El título no puede quedar vacío.');
  if (!nombre) return alert('El nombre no puede quedar vacío.');
  if (!whatsapp && !ig) return alert('Tiene que quedar al menos un contacto (WhatsApp o Instagram).');
  if (whatsapp && !/^\+?\d{6,15}$/.test(whatsapp)) return alert('El WhatsApp tiene que tener solo números.');
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) return alert('Revisá el usuario de Instagram.');
  if (modalidad === 'vender' && !(precio > 0)) return alert('Poné un precio (solo números).');

  // Los opcionales vacíos se borran del documento (deleteField) en vez de guardarse vacíos.
  const opcional = v => v ? v : deleteField();
  const datos = {
    titulo,
    nombre,
    autor: opcional($('leAutor').value.trim()),
    detalle: opcional($('leDetalle').value.trim()),
    zona: opcional($('leZona').value.trim()),
    whatsapp: opcional(whatsapp),
    instagram: opcional(ig ? '@' + ig : ''),
    tipo,
    edad: (tipo === 'crianza' || !$('leEdad').value) ? deleteField() : $('leEdad').value,
    estadoLibro: $('leEstadoLibro').value,
    modalidad,
    precio: modalidad === 'vender' ? precio : deleteField(),
    aceptaCanje: modalidad === 'canje' ? false : $('leAceptaCanje').checked,
    fotos: fotosEdit,
  };

  const btn = $('leGuardar');
  btn.disabled = true;
  btn.textContent = 'Guardando...';
  try {
    await updateDoc(doc(db, 'libros', editando.id), datos);
    cerrarEditor();
    await loadLibros();
  } catch (err) {
    alert('Error guardando: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar cambios';
  }
}

function render() {
  const pendientes = cache.filter(l => l.estado === 'pendiente');
  const ahora = new Date();
  const publicados = cache.filter(l => l.estado === 'publicado')
    .sort((a, b) => (diasRestantes(a, ahora) ?? 0) - (diasRestantes(b, ahora) ?? 0));
  const encontraron = cache.filter(l => l.estado === 'encontro_familia')
    .sort((a, b) => String(b.fechaEncontro || '').localeCompare(String(a.fechaEncontro || '')));

  document.getElementById('badgeLibros').textContent = pendientes.length ? ` (${pendientes.length})` : '';

  // Pendientes agrupados por envío (una familia puede mandar varios juntos).
  const grupos = {};
  pendientes.forEach(l => { (grupos[l.grupoId] = grupos[l.grupoId] || []).push(l); });

  const pendientesHtml = Object.entries(grupos).map(([gid, ls]) => `
    <div class="lib-grupo">
      <div class="lib-grupo-head">
        <div>
          <strong>${escapeHtml(ls[0].nombre)}</strong> · ${ls.length} libro${ls.length > 1 ? 's' : ''}
          <div class="card-meta">${contactoHtml(ls[0])} · 📅 ${fechaTexto(ls[0].fechaCreacion)}</div>
        </div>
        ${ls.length > 1 ? `<button class="btn-approve" data-accion="aprobar-grupo" data-id="${escapeHtml(gid)}">✓ Aprobar todos</button>` : ''}
      </div>
      ${ls.map(l => `
        <div class="card lib-card">
          ${fotosHtml(l)}
          <div class="card-info">${datosLibroHtml(l)}</div>
          <div class="card-actions">
            <button class="btn-approve" data-accion="aprobar" data-id="${l.id}">✓ Aprobar</button>
            <button class="btn-edit" data-accion="editar" data-id="${l.id}">✏️ Editar</button>
            <button class="btn-reject" data-accion="rechazar" data-id="${l.id}">✕ Rechazar</button>
          </div>
        </div>`).join('')}
    </div>`).join('');

  const publicadosHtml = publicados.map(l => {
    const dias = diasRestantes(l, ahora);
    const vencido = dias !== null && dias <= 0;
    const porVencer = !vencido && dias !== null && dias <= AVISO_VENCE_DIAS;
    const etiqueta = vencido
      ? '<span class="lib-vence vencido">Vencido · no se ve en la web</span>'
      : `<span class="lib-vence${porVencer ? ' pronto' : ''}">Vence en ${dias} día${dias === 1 ? '' : 's'} (${fechaTexto(l.fechaVence)})</span>`;
    return `
      <div class="card lib-card${vencido ? ' lib-apagado' : ''}">
        ${fotosHtml(l)}
        <div class="card-info">
          ${datosLibroHtml(l)}
          <div class="card-meta">${escapeHtml(l.nombre)} · ${contactoHtml(l)}</div>
          ${etiqueta}
        </div>
        <div class="card-actions">
          <button class="btn-approve" data-accion="encontro" data-id="${l.id}">💛 Encontró familia</button>
          <button class="btn-edit" data-accion="renovar" data-id="${l.id}">↻ Renovar ${DIAS_VIGENCIA} días</button>
          <button class="btn-edit" data-accion="editar" data-id="${l.id}">✏️ Editar</button>
          <button class="btn-delete" data-accion="eliminar" data-id="${l.id}">🗑 Eliminar</button>
        </div>
      </div>`;
  }).join('');

  const encontraronHtml = encontraron.map(l => {
    const conSello = esVisiblePublico(l, ahora);
    return `
      <div class="card lib-card lib-apagado">
        ${fotosHtml(l)}
        <div class="card-info">
          ${datosLibroHtml(l)}
          <div class="card-meta">${escapeHtml(l.nombre)} · encontró familia el ${fechaTexto(l.fechaEncontro)}
            ${conSello ? ' · <strong>se ve con el sello en la web</strong>' : ' · ya no se ve en la web'}</div>
        </div>
        <div class="card-actions">
          <button class="btn-edit" data-accion="republicar" data-id="${l.id}">↩ Volver a publicar</button>
          <button class="btn-edit" data-accion="editar" data-id="${l.id}">✏️ Editar</button>
          <button class="btn-delete" data-accion="eliminar" data-id="${l.id}">🗑 Eliminar</button>
        </div>
      </div>`;
  }).join('');

  document.getElementById('tabLibrosContenido').innerHTML = `
    <div class="section-title">Pendientes de aprobación (${pendientes.length})</div>
    ${pendientesHtml || '<div class="empty-msg">No hay libros pendientes 🎉</div>'}
    <div class="section-title" style="margin-top:36px">Publicados (${publicados.length})</div>
    ${publicadosHtml || '<div class="empty-msg">Todavía no hay libros publicados</div>'}
    <div class="section-title" style="margin-top:36px">Encontraron familia (${encontraron.length})</div>
    ${encontraronHtml || '<div class="empty-msg">Todavía ninguno 🌱</div>'}`;
}

// ── Acciones ──
function datosPublicar() {
  const ahora = new Date();
  return { estado: 'publicado', fechaPublicacion: ahora.toISOString(), fechaVence: sumarDias(DIAS_VIGENCIA, ahora) };
}

async function onClick(e) {
  const btn = e.target.closest('button[data-accion]');
  if (!btn) return;
  const { accion, id } = btn.dataset;
  const libro = cache.find(l => l.id === id);

  try {
    if (accion === 'editar') {
      abrirEditor(libro);
      return;
    } else if (accion === 'aprobar') {
      await updateDoc(doc(db, 'libros', id), datosPublicar());
    } else if (accion === 'aprobar-grupo') {
      const batch = writeBatch(db);
      const datos = datosPublicar();
      cache.filter(l => l.grupoId === id && l.estado === 'pendiente')
        .forEach(l => batch.update(doc(db, 'libros', l.id), datos));
      await batch.commit();
    } else if (accion === 'rechazar') {
      if (!confirm(`¿Rechazar "${libro?.titulo}"? Se borra y no se puede deshacer.`)) return;
      await deleteDoc(doc(db, 'libros', id));
    } else if (accion === 'renovar') {
      // Suma 60 días desde hoy (o desde el vencimiento actual, si todavía no venció).
      const actual = libro?.fechaVence ? new Date(libro.fechaVence) : new Date();
      const base = actual > new Date() ? actual : new Date();
      await updateDoc(doc(db, 'libros', id), { fechaVence: sumarDias(DIAS_VIGENCIA, base) });
    } else if (accion === 'encontro') {
      if (!confirm(`¿Marcar "${libro?.titulo}" como que encontró nueva familia? Se va a ver con el sello unos días y después se oculta.`)) return;
      await updateDoc(doc(db, 'libros', id), { estado: 'encontro_familia', fechaEncontro: new Date().toISOString() });
    } else if (accion === 'republicar') {
      await updateDoc(doc(db, 'libros', id), datosPublicar());
    } else if (accion === 'eliminar') {
      if (!confirm(`¿Eliminar "${libro?.titulo}"? No se puede deshacer.`)) return;
      await deleteDoc(doc(db, 'libros', id));
    } else {
      return;
    }
    await loadLibros();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}
