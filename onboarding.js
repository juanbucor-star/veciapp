
/************************************************************
 * ONBOARDING ULTRA PRO — Vecinos Unidos
 ************************************************************/

let tourSteps = [
  {
    selector: 'button[onclick="showView(\'news-feed-view\')"]',
    title: "Muro del barrio",
    text: "Acá ves publicaciones, novedades y avisos de tus vecinos."
  },
  {
    selector: 'button[onclick="showView(\'dashboard-view\')"]',
    title: "Panel vecinal",
    text: "Tu centro de control con accesos rápidos: trabajos, servicios, mapa."
  },
  {
    selector: 'button[onclick="showView(\'explore-services-view\')"]',
    title: "Servicios",
    text: "Encontrá proveedores cerca tuyo y solicitá trabajos."
  },
  {
    selector: 'button[onclick="showView(\'map-view\')"]',
    title: "Mapa del barrio",
    text: "Explorá proveedores y vecinos en el mapa según tu ubicación."
  },
  {
    selector: '#open-chat-button',
    title: "Chat",
    text: "Chateá rápido con vecinos o proveedores para coordinar trabajos."
  }
];

let currentStep = 0;
let overlay, spotlight, box, arrow;

window.startTour = function () {
  currentStep = 0;
  setupElements();
  showStep();
};

window.nextTourStep = function () {
  currentStep++;
  if (currentStep >= tourSteps.length) return endTour();
  showStep();
};

window.previousTourStep = function () {
  currentStep--;
  if (currentStep < 0) currentStep = 0;
  showStep();
};

function endTour() {
  overlay.classList.add("hidden");
  spotlight.classList.add("hidden");
  box.classList.add("hidden");
  arrow.classList.add("hidden");
}

function setupElements() {
  overlay = document.getElementById("tour-overlay");
  spotlight = document.getElementById("tour-spotlight");
  box = document.getElementById("tour-box");
  arrow = document.getElementById("tour-arrow");

  overlay.classList.remove("hidden");
  spotlight.classList.remove("hidden");
  box.classList.remove("hidden");
  arrow.classList.remove("hidden");
}

function showStep() {
  const step = tourSteps[currentStep];
  const el = document.querySelector(step.selector);
  if (!el) return nextTourStep();

  el.scrollIntoView({ behavior: "smooth", block: "center" });

  const rect = el.getBoundingClientRect();
  const top = rect.top + window.scrollY;
  const left = rect.left + window.scrollX;

  spotlight.style.top = (top - 12) + "px";
  spotlight.style.left = (left - 12) + "px";
  spotlight.style.width = (rect.width + 24) + "px";
  spotlight.style.height = (rect.height + 24) + "px";
  spotlight.classList.add("tour-spotlight-animate");

  arrow.style.top = (top + rect.height + 15) + "px";
  arrow.style.left = (left + rect.width/2 - 10) + "px";

  box.querySelector("#tour-title").innerText = step.title;
  box.querySelector("#tour-text").innerText = step.text;

  const spaceBelow = window.innerHeight - rect.bottom;
  if (spaceBelow < 200) {
    box.style.top = (top - 140) + "px";
  } else {
    box.style.top = (top + rect.height + 40) + "px";
  }
  box.style.left = (left + rect.width/2 - 150) + "px";
}
