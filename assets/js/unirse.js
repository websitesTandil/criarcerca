import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  getFirestore, collection, addDoc
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { firebaseConfig, emailjsConfig, cloudinaryConfig } from "./config.js";
import { CATEGORIES } from "./categories.js";
import { subcategoriesFor } from "./subcategories.js";
import { createMultiSelect } from "./multiselect.js";

emailjs.init(emailjsConfig.publicKey);

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ── Selector de categorías (elegís una o más de una vez) ──
const categoriaSelect = createMultiSelect(document.getElementById('categoriaSelect'), CATEGORIES, {
  placeholder: 'Seleccioná una o más categorías',
  onChange: updateSubcategoriaVisibility
});

// ── Subcategoría de fiestas: solo aparece si "fiestas" está entre las elegidas ──
let subcategoriaSelect = null;
function updateSubcategoriaVisibility() {
  const categorias = categoriaSelect.getValue();
  const group = document.getElementById('subcategoriaGroup');
  const options = subcategoriesFor('fiestas');

  if (!categorias.includes('fiestas') || options.length === 0) {
    group.style.display = 'none';
    return;
  }

  group.style.display = 'block';
  if (!subcategoriaSelect) {
    subcategoriaSelect = createMultiSelect(document.getElementById('subcategoriaSelect'), options, {
      placeholder: 'Seleccioná una o más opciones'
    });
  }
}

// ── Contador en vivo para los campos con límite de caracteres ──
function habilitarContador(inputId, countId) {
  const input = document.getElementById(inputId);
  const count = document.getElementById(countId);
  const actualizar = () => { count.textContent = input.value.length; };
  input.addEventListener('input', actualizar);
  actualizar();
}
habilitarContador('descripcion', 'descripcionCount');
habilitarContador('beneficio', 'beneficioCount');

// ── Plan: viene preseleccionado desde planes.html (?plan=estandar|premium|free) ──
const PLAN_INFO = {
  estandar: { label: 'Estándar', precio: '$5.000/mes' },
  premium: { label: 'Premium', precio: '$10.000/mes' },
};
const planSelect = document.getElementById('plan');
const requestedPlan = new URLSearchParams(window.location.search).get('plan');
if (requestedPlan === 'free' || PLAN_INFO[requestedPlan]) planSelect.value = requestedPlan;

window.updatePlanBanner = function() {
  const info = PLAN_INFO[planSelect.value];
  const banner = document.getElementById('planBanner');
  if (info) {
    banner.style.display = 'block';
    banner.innerHTML = `<strong>Plan ${info.label} (${info.precio})</strong>: completá tus datos y después coordinamos el pago por WhatsApp.`;
    return;
  }
  if (planSelect.value === 'free') {
    banner.style.display = 'block';
    banner.innerHTML = `<strong>Plan Gratis</strong>: tu descripción se muestra hasta 300 caracteres y no aparecés destacado. Si querés una ficha propia con más fotos y descripción, mirá los <a href="planes.html" style="color:var(--blush)">planes pagos</a>.`;
    return;
  }
  banner.style.display = 'none';
};
updatePlanBanner();

// ── Cloudinary upload ──
let selectedImageFile = null;
let uploadedImageUrl = '';

window.handleImageSelect = function(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    alert('La imagen no puede superar los 5MB.');
    return;
  }
  selectedImageFile = file;
  const reader = new FileReader();
  reader.onload = e => {
    document.getElementById('uploadPlaceholder').style.display = 'none';
    document.getElementById('uploadPreview').style.display = 'flex';
    document.getElementById('previewImg').src = e.target.result;
  };
  reader.readAsDataURL(file);
};

window.removeImage = function(e) {
  e.stopPropagation();
  selectedImageFile = null;
  uploadedImageUrl = '';
  document.getElementById('logoInput').value = '';
  document.getElementById('uploadPlaceholder').style.display = 'flex';
  document.getElementById('uploadPreview').style.display = 'none';
};

async function uploadToCloudinary(file) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cloudinaryConfig.preset);

  document.getElementById('uploadProgress').style.display = 'block';
  document.getElementById('uploadStatus').textContent = 'Subiendo imagen...';

  const xhr = new XMLHttpRequest();
  xhr.upload.onprogress = e => {
    if (e.lengthComputable) {
      const pct = Math.round((e.loaded / e.total) * 100);
      document.getElementById('uploadBarFill').style.width = pct + '%';
      document.getElementById('uploadStatus').textContent = `Subiendo... ${pct}%`;
    }
  };

  return new Promise((resolve, reject) => {
    xhr.onload = () => {
      if (xhr.status === 200) {
        const data = JSON.parse(xhr.responseText);
        document.getElementById('uploadStatus').textContent = '✅ Imagen subida';
        resolve(data.secure_url);
      } else {
        reject(new Error('Error al subir la imagen'));
      }
    };
    xhr.onerror = () => reject(new Error('Error de conexión'));
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloud}/image/upload`);
    xhr.send(formData);
  });
}

// ── Formulario → guarda en Firestore ──
window.submitForm = async function() {
  const nombre = document.getElementById('nombre').value.trim();
  const negocio = document.getElementById('negocio').value.trim();
  const categorias = categoriaSelect.getValue();
  const categoria = categorias[0] || '';
  const subcategorias = categorias.includes('fiestas') && subcategoriaSelect ? subcategoriaSelect.getValue() : [];
  const subcategoria = subcategorias[0] || '';
  const ubicacion = document.getElementById('ubicacion').value.trim();
  const whatsapp = document.getElementById('whatsapp').value.trim();
  const descripcion = document.getElementById('descripcion').value.trim().slice(0, 300);
  const instagram = document.getElementById('instagram').value.trim();
  const beneficio = document.getElementById('beneficio').value.trim().slice(0, 120);
  const planSolicitado = planSelect.value;

  if (!nombre || !negocio || !categoria || !ubicacion || !whatsapp || !descripcion) {
    alert('Por favor completá todos los campos obligatorios.');
    return;
  }

  if (!/^\+?\d+$/.test(whatsapp)) {
    alert('El WhatsApp debe tener solo números, sin espacios ni guiones (ej: 2494123456). Si es un número de otro país, escribilo con + adelante, ej: +17864980281.');
    return;
  }

  if (/\s/.test(instagram)) {
    alert('El usuario de Instagram no puede tener espacios (ej: @tunombre).');
    return;
  }

  if (categorias.includes('fiestas') && subcategorias.length === 0) {
    alert('Por favor seleccioná qué tipo de servicio para fiestas ofrecés.');
    return;
  }

  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  btn.textContent = 'Enviando...';

  try {
    // Subir imagen a Cloudinary si hay una seleccionada
    if (selectedImageFile) {
      btn.textContent = 'Subiendo imagen...';
      uploadedImageUrl = await uploadToCloudinary(selectedImageFile);
    }

    // Guardar en Firestore
    await addDoc(collection(db, "solicitudes"), {
      nombre,
      negocio,
      categoria,
      categorias,
      subcategoria,
      subcategorias,
      location: ubicacion,
      whatsapp,
      instagram,
      descripcion,
      beneficio,
      image: uploadedImageUrl || '',
      planSolicitado,
      pendiente: true,
      fechaSolicitud: new Date().toISOString()
    });

    // Notificar por mail
    try {
      await emailjs.send(emailjsConfig.serviceId, emailjsConfig.templateId, {
        asunto: `🌿 Nuevo negocio para aprobar: ${negocio}`,
        negocio: negocio,
        nombre: nombre,
        categoria: categoria,
        subcategoria: subcategoria,
        ubicacion: ubicacion,
        whatsapp: whatsapp,
        instagram: instagram,
        descripcion: descripcion,
        beneficio: beneficio,
        planSolicitado: planSolicitado,
        to_email: emailjsConfig.toEmail
      });
    } catch(mailErr) {
      console.warn('Email no enviado:', mailErr);
    }

    document.getElementById('formContent').style.display = 'none';
    document.getElementById('formSuccess').style.display = 'block';

    const info = PLAN_INFO[planSolicitado];
    if (info) {
      const cta = document.getElementById('successCtaPlan');
      cta.style.display = 'block';
      cta.innerHTML = `Ahora coordinemos el pago del plan ${info.label}: <a href="https://wa.me/5492494209036?text=${encodeURIComponent(`Hola! Acabo de sumarme a Criar Cerca (${negocio}) y quiero el plan ${info.label}`)}" target="_blank">Escribinos por WhatsApp</a>`;
    }
  } catch (err) {
    console.error("Error:", err);
    alert('Hubo un error al enviar tu solicitud. Por favor intentá de nuevo.');
    btn.disabled = false;
    btn.textContent = 'Quiero aparecer en el directorio 🌿';
    document.getElementById('uploadProgress').style.display = 'none';
  }
};

// ── Scroll animations ──
const observer = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
}, { threshold: 0.1 });
document.querySelectorAll('.fade-in').forEach(el => observer.observe(el));
