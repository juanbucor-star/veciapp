/******************************************************
 * ONBOARDING ULTRA PRO — Vecinos Unidos
 ******************************************************/

window.onboardingLoaded = true;

window.tourSteps = [
  {
    selector: "button[onclick=\"showView('news-feed-view')\"]",
    title: "Inicio — Muro del Barrio",
    text: "Aquí ves las últimas novedades del barrio: publicaciones, fotos, anuncios y más."
  },
  {
    selector: "button[onclick=\"showView('dashboard-view')\"]",
    title: "Panel Vecinal",
    text: "Acceso rápido a tus trabajos, actividad, servicios y herramientas."
  },
  {
    selector: "button[onclick=\"showView('explore-services-view')\"]",
    title: "Comercios y Servicios",
    text: "Buscá proveedores locales y comercios cerca de donde vivís."
  },
  {
    selector: "button[onclick=\"showView('map-view')\"]",
    title: "Mapa del Barrio",
    text: "Mostrá proveedores, vecinos y servicios en el mapa."
  },
  {
    selector: "button[onclick=\"showView('requests-view')\"]",
    title: "Gestión de Trabajos",
    text: "Controlá tus pedidos, trabajos como proveedor y contactos."
  },
  {
    selector: "button[onclick*=\"notifications-view\"]",
    title: "Notificaciones",
    text: "Enterate cuando alguien te contacta, comenta o interactúa con vos."
  },
  {
    selector: "button[onclick=\"showView('chat-view')\"]",
    title: "Mensajes",
    text: "Chateá en tiempo real con vecinos y proveedores."
  }
];

let currentStep = 0;

window.startTour = function () {
  currentStep = 0;
  prepareOverlay();
  showStep();
};

window.nextTourStep = function () {
  currentStep++;
  if (currentStep >= tourSteps.length) return endTour();
  showStep();
};

function endTour() {
  document.getElementById("tour-overlay").classList.add("hidden");
  document.getElementById("tour-spotlight").classList.add("hidden");
  document.getElementById("tour-arrow").classList.add("hidden");
  document.getElementById("tour-box").classList.add("hidden");
}

function prepareOverlay() {
  document.getElementById("tour-overlay").classList.remove("hidden");
  document.getElementById("tour-spotlight").classList.remove("hidden");
  document.getElementById("tour-arrow").classList.remove("hidden");
  document.getElementById("tour-box").classList.remove("hidden");
}

function showStep() {
  const step = window.tourSteps[currentStep];
  const element = document.querySelector(step.selector);

  if (!element) return window.nextTourStep();

  const rect = element.getBoundingClientRect();

  const spotlight = document.getElementById("tour-spotlight");
  const arrow = document.getElementById("tour-arrow");
  const box = document.getElementById("tour-box");

  const top = rect.top + window.scrollY;
  const left = rect.left + window.scrollX;

  spotlight.style.top = (top - 12) + "px";
  spotlight.style.left = (left - 12) + "px";
  spotlight.style.width = (rect.width + 24) + "px";
  spotlight.style.height = (rect.height + 24) + "px";

  arrow.style.top = (top + rect.height + 12) + "px";
  arrow.style.left = (left + rect.width / 2 - 10) + "px";

  const titleEl = document.getElementById("tour-title");
  const textEl = document.getElementById("tour-text");

  if (titleEl) titleEl.textContent = step.title;
  if (textEl) textEl.textContent = step.text;

  box.style.top = (top + rect.height + 40) + "px";
  box.style.left = (left + rect.width / 2 - 150) + "px";
}
