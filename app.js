import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
  setDoc,
  limit,
  arrayUnion,
  arrayRemove,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// app.js — Lógica principal de Vecinos Unidos (modularizado)
const auth = window.auth;
const db = window.db;
const storage = window.storage;

window.currentServiceDetailId = null;
window.currentServiceProviderId = null;

/******************************************************
 *  NORMALIZADOR DE CATEGORÍAS (AUTO-FIX)
 ******************************************************/
window.normalizeCategory = function (raw) {
  if (!raw) return "Otros";

  const c = raw.trim().toLowerCase();

  const map = {
    // Electricidad
    "electricista": "Electricidad",
    "eletricista": "Electricidad",
    "electrisista": "Electricidad",
    "electricidadd": "Electricidad",
    "electricidad": "Electricidad",

    // Plomería
    "plomeria": "Plomería",
    "plomero": "Plomería",
    "plomería": "Plomería",
    "plomeria ": "Plomería",

    // Gasista
    "gasista": "Gasista",
    "gazista": "Gasista",
    "gas": "Gasista",

    // Construcción
    "albañil": "Construcción",
    "albañileria": "Construcción",
    "albanil": "Construcción",
    "construccion": "Construcción",
    "construcción": "Construcción",

    // Hogar
    "hogar": "Hogar",
    "domestico": "Hogar",
    "doméstico": "Hogar",
  };

  return map[c] || raw;
};


/******************************************************
 *  AUTO-CORRECTOR: Repara categorías guardadas mal
 ******************************************************/
window.autofixServiceCategories = async function () {
  const q = await getDocs(collection(db, "services"));

  q.forEach(async (docSnap) => {
    const data = docSnap.data();
    if (!data.category) return;

    const corrected = window.normalizeCategory(data.category);

    if (corrected !== data.category) {
      console.log(` Corrigiendo categoría: ${data.category} → ${corrected}`);

      await updateDoc(doc(db, "services", docSnap.id), {
        category: corrected
      });
    }
  });

  console.log("✔ Normalización de categorías completada");
};


/******************************************************
 * 5) FUNCIONES DE INTERACCIÓN DEL MURO
 ******************************************************/

/**
 * Envía una solicitud de contacto (o mensaje inicial) a otro usuario.
 * @param {string} recipientId - El ID del usuario al que se le envía la solicitud.
 */


/******************************************************
 * GOOGLE MAPS — AUTOCOMPLETE GLOBAL
 ******************************************************/
let autocompleteInputs = [];

window.enableAutocomplete = function (inputId, callback) {
  const el = document.getElementById(inputId);
  if (!el) return;

  const auto = new google.maps.places.Autocomplete(el, {
    fields: ["address_components", "geometry", "formatted_address"],
    types: ["address"]
  });

  auto.addListener("place_changed", () => {
    const place = auto.getPlace();
    callback(formatPlace(place));
  });

  autocompleteInputs.push(auto);
};

function formatPlace(place) {
  let street = place.formatted_address || "";
  let lat = place.geometry?.location?.lat() ?? null;
  let lng = place.geometry?.location?.lng() ?? null;

  let neighborhood = "";
  let locality = ""; 

  (place.address_components || []).forEach((c) => {
    if (c.types.includes("neighborhood") || c.types.includes("sublocality")) neighborhood = c.long_name;
    if (c.types.includes("locality") && !neighborhood) locality = c.long_name; 
  });

  return {
    street,
    lat,
    lng,
    neighborhood: neighborhood || locality || "Sin barrio"
  };
}

/******************************************************
 * 2) UTILIDADES (Navegación + Modales + Upload)
 ******************************************************/
window.showView = function (viewId) {
  document.querySelectorAll(".view").forEach((v) => (v.style.display = "none"));
  const el = document.getElementById(viewId);
  if (el) el.style.display = "block";
};

window.showToast = function (text, type = "info") {
  const toast = document.createElement("div");
  toast.style.position = "fixed";
  toast.style.bottom = "20px";
  toast.style.right = "20px";
  toast.style.zIndex = "9999";
  toast.style.background = type === "error" ? "#dc2626" : (type === "success" ? "#16a34a" : "#2563eb");
  toast.style.color = "#ffffff";
  toast.style.padding = "10px 16px";
  toast.style.borderRadius = "8px";
  toast.style.fontSize = "14px";
  toast.style.boxShadow = "0 4px 12px rgba(0,0,0,0.2)";
  toast.style.display = "flex";
  toast.style.alignItems = "center";
  toast.style.gap = "8px";

  toast.innerHTML = `<i class="fa-solid fa-bell"></i> ${text}`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
};

function formatDate(ts) {
  if (!ts || !ts.seconds) return "";
  return new Date(ts.seconds * 1000).toLocaleString();
}

// Helper para formatear fechas futuras (Eventos)
function formatFutureDate(isoStringOrTs) {
    if (!isoStringOrTs) return "Fecha a confirmar";
    // Si viene de Firestore Timestamp
    if(isoStringOrTs.seconds) return new Date(isoStringOrTs.seconds * 1000).toLocaleString();
    // Si es string ISO
    return new Date(isoStringOrTs).toLocaleString();
}

function getDistanceKm(lat1, lng1, lat2, lng2) {
  function toRad(x) { return x * Math.PI / 180; }

  const R = 6371; // km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng/2) * Math.sin(dLng/2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}


function setTabActive(btn, active) {
  if (!btn) return;
  if (active) {
    btn.classList.add("bg-blue-600", "text-white");
    btn.classList.remove("bg-gray-200", "text-gray-800");
  } else {
    btn.classList.remove("bg-blue-600", "text-white");
    btn.classList.add("bg-gray-200", "text-gray-800");
  }
}

// Función auxiliar para subir imágenes a Firebase Storage
async function uploadImageFile(file) {
  if (!file) return null;
  try {
    // Crear referencia: images/UID_TIMESTAMP_NOMBRE
    const storageRef = ref(storage, `images/${auth.currentUser.uid}_${Date.now()}_${file.name}`);
    const snapshot = await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(snapshot.ref);
    return downloadURL;
  } catch (e) {
    console.error("Error subiendo imagen:", e);
    window.showToast("Error al subir la imagen. Intenta de nuevo.");
    return null;
  }
}

/******************************************************
 * 3) ESTADO GLOBAL
 ******************************************************/
let currentUserProfile = null;
let allServices = [];
let allNeighborhoods = [];

let currentChatId = null;
let currentChatPartnerId = null;
let currentReviewTarget = null;
let selectedServiceForRequest = null;

let requestsClientCache = [];
let requestsProviderCache = [];
let requestsContactsCache = [];

let lastProfileLocation = null;

// Helper centralizado: nombre visible del usuario actual
function getCurrentUserDisplayName() {
  const user = auth.currentUser;
  if (!user) return "Visitante";

  if (currentUserProfile && currentUserProfile.name) {
    return currentUserProfile.name;
  }

  if (user.displayName) return user.displayName;
  if (user.email) return user.email;

  return "Vecino";
}

let providersMap = null;
let providerMarkers = [];
let providersMapUnsub = null;
let allProvidersCache = []; 
let allNeighborsCache = [];

let profileAddressAutocomplete = null;
let notificationsUnsub = null;

let editingServiceId = null;

/******************************************************
 * 4) AUTENTICACIÓN
 ******************************************************/
window.login = async function () {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    window.showToast("Error al iniciar sesión: " + e.message);
  }
};

window.register = async function () {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    // Regla Firestore: allow create: if isOwner(userId) -> OK
    await setDoc(doc(db, "users", cred.user.uid), {
      email,
      createdAt: serverTimestamp(),
      isProvider: false
    });
  } catch (e) {
    window.showToast("Error al registrarte: " + e.message);
  }
};

window.logout = async function () {
  await signOut(auth);
};

/******************************************************
 * 5) SESIÓN
 ******************************************************/
window.listenNotificationBadge = function () {
  const user = auth.currentUser;
  if (!user) return;

  const q = query(
    collection(db, "notifications"),
    where("userId", "==", user.uid),
    where("seen", "==", false)
  );

  if (window._notiBadgeUnsub) window._notiBadgeUnsub();

  window._notiBadgeUnsub = onSnapshot(q, (snap) => {
    const badge = document.getElementById("notifications-badge");
    if (!badge) return;

    const count = snap.size;

    if (count === 0) {
      badge.classList.add("hidden");
    } else {
      badge.classList.remove("hidden");
      badge.innerText = count > 99 ? "99+" : count;
    }
  });
};

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    document.getElementById("nav-login-btn")?.classList.remove("hidden");
    document.getElementById("nav-logout-btn")?.classList.add("hidden");
    document.getElementById("current-user-label").innerText = "Visitante";
    if (notificationsUnsub) notificationsUnsub(); 
    if (providersMapUnsub) providersMapUnsub();
    showView("auth-view"); 
    return;
  }

  document.getElementById("nav-login-btn")?.classList.add("hidden");
  document.getElementById("nav-logout-btn")?.classList.remove("hidden");
  document.getElementById("current-user-label").innerText = user.email;

  await loadUserProfile(); 
  subscribeNeighborhoods(); 
  subscribeProvidersForMap(); 
  subscribeNotifications(); 
listenNotificationBadge();

  // Barrio por defecto = el del usuario
  if (window.currentUserProfile?.neighborhood) {
    window.currentViewingNeighborhood = window.currentUserProfile.neighborhood;
  } else {
    window.currentViewingNeighborhood = "TODOS";
  }

  loadPosts(); 
  loadExploreServices(); 
  loadChatList(); 
  switchRequestsTab("client"); 
  window.loadNeighborDirectory(); 
  
  // Cargas de nuevas funcionalidades
  window.loadLostAndFound();
  window.loadNeighborhoodEvents();

  showView("news-feed-view"); 

  if (typeof window.onAppReadyAdvanced === "function") {
    try {
      window.onAppReadyAdvanced();
    } catch (e) {
      console.error("Error en onAppReadyAdvanced", e);
    }
  }
});

/******************************************************
 * 6) PERFIL + GEOLOCALIZACIÓN + ROLES
 ******************************************************/
async function loadUserProfile() {
  const user = auth.currentUser;
  if (!user) return;

  const snap = await getDoc(doc(db, "users", user.uid));
  currentUserProfile = snap.exists() ? snap.data() : null;

  const name = currentUserProfile?.name || user.email;

  //  Siempre garantizar un barrio válido
  const neighborhood =
    currentUserProfile?.neighborhood && currentUserProfile.neighborhood !== "N/A"
      ? currentUserProfile.neighborhood
      : "Sin barrio";

  const profileNameEl = document.getElementById("profile-name");
  if (profileNameEl) profileNameEl.innerText = name;

  const profileZoneEl = document.getElementById("profile-zone");
  if (profileZoneEl) profileZoneEl.innerText = "Barrio: " + neighborhood;

  const nameInput = document.getElementById("profile-name-input");
  if (nameInput) nameInput.value = name;

  const addressInput = document.getElementById("profile-address");
  if (addressInput) addressInput.value = currentUserProfile?.address || "";

  const neighborhoodLabel = document.getElementById("profile-neighborhood-label");
  if (neighborhoodLabel) neighborhoodLabel.innerText = "Barrio: " + neighborhood;

  const isProvider = currentUserProfile?.isProvider === true;
  if (isProvider) {
    document.getElementById("profile-provider-chip")?.classList.remove("hidden");
    document.getElementById("profile-provider-info")?.classList.remove("hidden");
    document.getElementById("provider-tab-btn")?.classList.remove("hidden");
    document.getElementById("add-service-btn")?.classList.remove("hidden");
  } else {
    document.getElementById("profile-provider-chip")?.classList.add("hidden");
    document.getElementById("profile-provider-info")?.classList.add("hidden");
    document.getElementById("provider-tab-btn")?.classList.add("hidden");
    document.getElementById("add-service-btn")?.classList.add("hidden");
  }

  //  Actualizo el perfil corregido en memoria
  currentUserProfile.neighborhood = neighborhood;
}
window.loadUserProfile = loadUserProfile;

window.saveProfile = async function () {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión");

  const name = document.getElementById("profile-name-input").value.trim();
  const address = document.getElementById("profile-address").value.trim();

  let neighborhood =
    lastProfileLocation?.neighborhood ||
    currentUserProfile?.neighborhood ||
    "Sin barrio"; //  nunca null

  const payload = {
    name: name || currentUserProfile?.name || user.email,
    address,
    neighborhood, //  nunca null
    updatedAt: serverTimestamp()
  };

  if (lastProfileLocation?.lat && lastProfileLocation?.lng) {
    payload.location = {
      lat: lastProfileLocation.lat,
      lng: lastProfileLocation.lng
    };
  }

  // Guardar en Firestore
  await setDoc(
    doc(db, "users", user.uid),
    { ...payload, isProvider: currentUserProfile?.isProvider ?? false },
    { merge: true }
  );

  // Actualizar cache local
  currentUserProfile = {
    ...(currentUserProfile || {}),
    ...payload
  };


  // Regla Firestore: match /neighborhoods/... allow create, update: if isLoggedIn() -> OK
  if (neighborhood) {
    const slug = neighborhood.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-");
    await setDoc(doc(db, "neighborhoods", slug), {
      name: neighborhood,
      updatedAt: serverTimestamp()
    });
  }

  // Notificación de actualización de perfil
  try {
    await addDoc(collection(db, "notifications"), {
      userId: user.uid,
      type: "profile_updated",
      fromUserId: user.uid,
      message: `Actualizaste tu nombre a ${payload.name}`,
      createdAt: serverTimestamp(),
      seen: false
    });
  } catch (e) {
    console.log("No se pudo registrar notificación de perfil actualizado", e);
  }

  showToast("Perfil actualizado");
  await loadUserProfile();
};
window.setProviderStatus = async function (flag) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión");

  // Regla Firestore: allow update: if isOwner(userId) -> OK
  await setDoc(
    doc(db, "users", user.uid),
    { isProvider: !!flag },
    { merge: true }
  );

  currentUserProfile = {
    ...(currentUserProfile || {}),
    isProvider: !!flag
  };

  await loadUserProfile();
  showToast(flag ? "Ahora sos proveedor" : "Dejaste de ser proveedor");
};

function initProfileAutocomplete() {
  const input = document.getElementById("profile-address");
  if (!input || !window.google || !google.maps || !google.maps.places) return;

  profileAddressAutocomplete = new google.maps.places.Autocomplete(input, {
    types: ["geocode"],
    componentRestrictions: { country: "ar" }
  });

  profileAddressAutocomplete.addListener("place_changed", () => {
    const place = profileAddressAutocomplete.getPlace();
    if (!place.geometry) return;

    const lat = place.geometry.location.lat();
    const lng = place.geometry.location.lng();
    let street = "";
    let neighborhood = "";
    let city = "";

    place.address_components.forEach((c) => {
      if (c.types.includes("route")) street = c.long_name;
      if (c.types.includes("street_number")) street += " " + c.long_name;
      if (c.types.includes("neighborhood") || c.types.includes("sublocality")) {
        neighborhood = c.long_name; 
      }
      if (c.types.includes("locality")) city = c.long_name; 
    });

    lastProfileLocation = { lat, lng, street, neighborhood: neighborhood || city, city };

    const neighborhoodLabel = document.getElementById("profile-neighborhood-label");
    if (neighborhoodLabel) {
      neighborhoodLabel.innerText = "Barrio: " + (neighborhood || city || "N/A");
    }
  });
}

/******************************************************
 * 6.5) DIRECTORIO DE VECINOS
 ******************************************************/
window.loadNeighborDirectory = async function () {
  const user = auth.currentUser;
  if (!user) return;

  const directoryList = document.getElementById("neighbor-directory-list");
  if (!directoryList) return;

  directoryList.innerHTML = `<p class="text-sm text-center text-gray-500">Cargando vecinos...</p>`;

  // Regla Firestore: allow read: if isLoggedIn() -> OK
  const qUsers = query(
    collection(db, "users"),
    orderBy("name", "asc") 
  );
  
  const snap = await getDocs(qUsers);
  allNeighborsCache = [];

  snap.forEach((docSnap) => {
    const d = docSnap.data();
    if (docSnap.id === user.uid) return; // Omitir usuario actual

    allNeighborsCache.push({
      id: docSnap.id,
      name: d.name || d.email || "Vecino",
      email: d.email || "",
      neighborhood: d.neighborhood || "N/A",
      isProvider: d.isProvider === true
    });
  });

  renderNeighborDirectory(allNeighborsCache);
};

function renderNeighborDirectory(neighbors) {
  const directoryList = document.getElementById("neighbor-directory-list");
  if (!directoryList) return;
  directoryList.innerHTML = "";

  if (neighbors.length === 0) {
    directoryList.innerHTML = `<p class="text-sm text-center text-gray-500">No se encontraron vecinos con ese criterio.</p>`;
    return;
  }

  neighbors.forEach(n => {
    directoryList.innerHTML += `
      <div class="card flex justify-between items-center">
        <div>
          <h4 class="font-semibold">${n.name}</h4>
          <p class="text-xs text-slate-500">${n.neighborhood}</p>
          ${n.isProvider ? `<span class="chip chip-soft text-xs bg-purple-100 text-purple-800">Proveedor</span>` : ''}
        </div>
        <div class="flex gap-2">
          <button class="btn text-xs px-3 py-1 bg-blue-600 text-white"
                  onclick="window.contactNeighborFromDirectory && window.contactNeighborFromDirectory('${n.id}', this)">
            Contactar
          </button>
          <button class="btn text-xs px-3 py-1 bg-gray-200 text-gray-800"
                  onclick="window.openUserProfile('${n.id}')">
            Ver Perfil
          </button>
        </div>
      </div>
    `;
  });
}

window.searchNeighbors = function () {
  const query = document.getElementById("neighbor-search-query").value.trim().toLowerCase();
  
  const filtered = allNeighborsCache.filter(n => 
    (n.name || "").toLowerCase().includes(query) || 
    (n.email || "").toLowerCase().includes(query) || 
    (n.neighborhood || "").toLowerCase().includes(query)
  );

  renderNeighborDirectory(filtered);
};

window.contactNeighborFromDirectory = async function(targetId, btnEl) {
  const user = auth.currentUser;
  if (!user) {
    window.showToast("Iniciá sesión para contactar vecinos.");
    return;
  }

  // 🚫 Bloqueo de auto-contacto desde directorio
  if (user.uid === targetId) {
    window.showToast("No podés contactarte con vos mismo.", "info");
    if (btnEl) {
      try {
        btnEl.innerText = "Sos vos :)";
        btnEl.disabled = true;
        btnEl.classList.add("opacity-60","cursor-not-allowed");
      } catch(e){}
    }
    return;
  }

  try {
    const q = query(
      collection(db, "contactRequests"),
      where("requesterId", "==", user.uid),
      where("targetId", "==", targetId),
      orderBy("createdAt", "desc"),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const last = snap.docs[0].data();
      if (last.createdAt && last.createdAt.toMillis() > Date.now() - 86400000) {
        if (btnEl) {
          btnEl.innerText = "Ya contactaste";
          btnEl.disabled = true;
          btnEl.classList.add("opacity-60","cursor-not-allowed");
        }
        window.showToast("Ya contactaste a este vecino hace menos de 24 horas.", "info");
        return;
      }
    }

    await addDoc(collection(db, "contactRequests"), {
      requesterId: user.uid,
      requesterName: getCurrentUserDisplayName(),
      targetId,
      status: "Pendiente",
      createdAt: serverTimestamp()
    });

    await addDoc(collection(db, "notifications"), {
      userId: targetId,
      type: "contact_requested",
      fromUserId: user.uid,
      message: getCurrentUserDisplayName() + " quiere contactarte",
      createdAt: serverTimestamp(),
      seen: false
    });

    if (btnEl) {
      btnEl.innerText = "Solicitud enviada";
      btnEl.disabled = true;
      btnEl.classList.add("opacity-60","cursor-not-allowed");
    }

    window.showToast("Solicitud enviada. El vecino deberá aceptarla.", "success");
  } catch(e) {
    console.error("Error en contacto desde directorio:", e);
    window.showToast("No se pudo enviar la solicitud.", "error");
  }
};


/******************************************************
 * 7) BARRIOS DINÁMICOS (SELECT BUSCADOR)
 ******************************************************/
function subscribeNeighborhoods() {
  
const selSearch = document.getElementById("search-neighborhood");
const selWall = document.getElementById("wall-neighborhood-select");

const qNB = query(collection(db, "neighborhoods"), orderBy("name", "asc"));
onSnapshot(qNB, (snap) => {
  allNeighborhoods = [];

  if (selSearch) {
    selSearch.innerHTML = `<option value="">Todos los barrios</option>`;
  }
  if (selWall) {
    const prev = selWall.value;
    selWall.innerHTML = `
      <option value="">Mi barrio</option>
      <option value="TODOS">Todos los barrios</option>
    `;
  }

  snap.forEach((d) => {
    const n = d.data().name;
    if (!n) return;
    allNeighborhoods.push(n);
    if (selSearch) {
      selSearch.innerHTML += `<option value="${n}">${n}</option>`;
    }
    if (selWall) {
      selWall.innerHTML += `<option value="${n}">${n}</option>`;
    }
  });
});

if (selWall && !selWall.dataset.bound) {
  selWall.dataset.bound = "1";
  selWall.addEventListener("change", (e) => {
    const val = e.target.value;
    let nextFilter = null;

    if (!val) {
      nextFilter = currentUserProfile?.neighborhood || "Sin barrio";
    } else if (val === "TODOS") {
      nextFilter = "TODOS";
    } else {
      nextFilter = val;
    }

    window.currentViewingNeighborhood = nextFilter;
    if (typeof window.loadPosts === "function") {
      window.loadPosts(nextFilter);
    } else {
      renderPostsFromCache();
    }
    window.updatePostsHeader(nextFilter);
  });
}

}

/******************************************************
 * 8) MAPA DE PROVEEDORES + FILTROS
 ******************************************************/
function initProvidersMap() {
  const mapEl = document.getElementById("providers-map");
  if (!mapEl || !window.google || !google.maps) return;

  if (!providersMap) {
    providersMap = new google.maps.Map(mapEl, {
center: { lat: -31.4167, lng: -64.1833 },
      zoom: 12
    });
  }
}

function renderProvidersOnMap(providers) {
  const limitedProviders = providers.slice(0, 100);

  if (!providersMap || !window.google || !google.maps) return;

  providerMarkers.forEach((m) => m.setMap(null));
  providerMarkers = [];

  limitedProviders.forEach((p) => {
    if (!p.location || typeof p.location.lat !== "number") return;

    const marker = new google.maps.Marker({
      position: { lat: p.location.lat, lng: p.location.lng },
      map: providersMap,
      title: p.name
    });

    const info = new google.maps.InfoWindow({
      content: `
        <div style="font-family:Poppins,sans-serif;font-size:12px;">
          <strong>${p.name}</strong><br/>
          ${p.neighborhood ? "Barrio: " + p.neighborhood + "<br/>" : ""}
          <button onclick="window.openUserProfile('${p.id}')"
                  style="margin-top:4px;padding:4px 8px;border-radius:999px;background:#2563eb;color:#fff;border:none;cursor:pointer;font-size:11px;">
            Ver perfil
          </button>
        </div>
      `
    });

    marker.addListener("click", () => {
      info.open(providersMap, marker);
    });

    providerMarkers.push(marker);
  });
}

// Suscripción en tiempo real para cargar proveedores
function subscribeProvidersForMap() {
  const user = auth.currentUser;
  if (!user) return;

  if (providersMapUnsub) providersMapUnsub();

  const qUsers = query(collection(db, "users"), where("isProvider", "==", true), limit(100));

  providersMapUnsub = onSnapshot(qUsers, async (snap) => {
    let tempProviders = [];
    
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!d.location || typeof d.location.lat !== "number") return; 
      tempProviders.push({
        id: docSnap.id,
        name: d.name || d.email || "Proveedor",
        neighborhood: d.neighborhood || "",
        location: d.location,
      });
    });

    allProvidersCache = tempProviders;
    
    const filterVal = document.getElementById("map-category-filter")?.value || "";
    filterMapByCategory(filterVal);
  });
}

window.filterMapByCategory = function(filterValue) {
  if (!providersMap || !window.google) return;

  // Si no elige categoría → mostrar todos
  if (!filterValue) {
    renderProvidersOnMap(allProvidersCache);
    return;
  }

  const cat = filterValue.toLowerCase();

  // 1) Buscar qué proveedores ofrecen servicios de esta categoría
  const providersWithCategory = [];
  allServices.forEach(s => {
    if ((s.category || "").toLowerCase() === cat) {
      if (!providersWithCategory.includes(s.providerId)) {
        providersWithCategory.push(s.providerId);
      }
    }
  });

  // 2) Filtrar proveedores en el mapa
  const filtered = allProvidersCache.filter(p =>
    providersWithCategory.includes(p.id)
  );

  renderProvidersOnMap(filtered);
};

/******************************************************
 * VARIABLES GLOBALES DEL MURO
 ******************************************************/
window.postsCache = [];
window.postFilter = "all";
window.currentViewingNeighborhood = null;
window.userNeighborhood = null;

/******************************************************
 * 9) MURO: POSTS + UPLOAD IMAGEN + BOTÓN PÁNICO
 ******************************************************/
/******************************************************
 * PUBLICAR POST (FUNCIONAL Y COMPLETO)
 ******************************************************/
window.publishPost = async function () {

  const myBarrio = currentUserProfile?.neighborhood || "Sin barrio";
  const viewingBarrio = window.currentViewingNeighborhood || myBarrio;

  // 🔒 Seguridad: solo se puede publicar en el muro de tu propio barrio
  if (
    viewingBarrio &&
    viewingBarrio !== myBarrio &&
    viewingBarrio !== "TODOS" &&
    viewingBarrio !== "GLOBAL" &&
    viewingBarrio !== "(cerca de vos)"
  ) {
    window.showToast("Solo podés publicar en el muro de tu propio barrio.", "error");
    return;
  }

  const user = auth.currentUser;
  if (!user) {
    window.showToast("Iniciá sesión para publicar.", "error");
    return;
  }

  const text = document.getElementById("post-text").value.trim();
  const category = document.getElementById("post-category").value;
  const fileInput = document.getElementById("post-file-input");
  const file = fileInput?.files?.[0] || null;
  const geoCheckbox = document.getElementById("post-geo-enabled");
  const geoEnabled = geoCheckbox ? geoCheckbox.checked : false;

  if (!text) {
    window.showToast("Escribí algo para publicar.", "error");
    return;
  }

  // Subir imagen si hay
  let imageUrl = "";
  if (file) {
    imageUrl = await uploadImageFile(file);
  }

  // Si el usuario tiene ubicación guardada y marcó "Adjuntar ubicación",
  // guardamos una copia aproximada en el post para poder calcular distancias.
  let postLocation = null;
  if (geoEnabled && currentUserProfile?.location && typeof currentUserProfile.location.lat === "number") {
    postLocation = {
      lat: currentUserProfile.location.lat,
      lng: currentUserProfile.location.lng
    };
  }

  const refPosts = collection(db, "posts");

  const payload = {
    userId: user.uid,
    userName: currentUserProfile?.name || user.email || "Vecino",
    text,
    category,
    imageUrl,
    neighborhood: currentUserProfile?.neighborhood || "Sin especificar",
    createdAt: serverTimestamp()
  };

  if (postLocation) {
    payload.location = postLocation;
  }

  await addDoc(refPosts, payload);

  // Limpiar UI
  document.getElementById("post-text").value = "";
  fileInput.value = "";
  if (geoCheckbox) geoCheckbox.checked = false;
  window.showToast("Publicado correctamente", "success");
};


/******************************************************
 * GEOLOCALIZACIÓN — USAR UBICACIÓN REAL
 ******************************************************/

function detectNeighborhoodFromPosts(lat, lng) {
  if (!Array.isArray(window.postsCache) || window.postsCache.length === 0) return null;

  let bestPost = null;
  let bestDist = Infinity;

  for (const p of window.postsCache) {
    if (!p.location || typeof p.location.lat !== "number" || typeof p.location.lng !== "number") continue;
    const d = getDistanceKm(lat, lng, p.location.lat, p.location.lng);
    if (d < bestDist) {
      bestDist = d;
      bestPost = p;
    }
  }

  if (!bestPost || !bestPost.neighborhood) return null;

  // Solo aceptar si está relativamente cerca (por ejemplo, < 3 km)
  if (bestDist > 3) return null;

  return bestPost.neighborhood;
}


window.useMyGeoLocation = async function () {
  if (!navigator.geolocation) {
    window.showToast("Tu navegador no permite obtener tu ubicación.", "error");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      let proceed = true;
      const profileLoc = currentUserProfile?.location;
      if (profileLoc && typeof profileLoc.lat === "number" && typeof profileLoc.lng === "number") {
        const d = getDistanceKm(profileLoc.lat, profileLoc.lng, lat, lng);
        if (d > 1.0) {
          proceed = window.confirm(
            `Estás aprox. a ${d.toFixed(1)} km de tu dirección guardada. ¿Querés ver publicaciones cerca de donde estás ahora?`
          );
        }
      }

      if (!proceed) return;

      const nearestBarrio = detectNeighborhoodFromPosts(lat, lng);
      if (nearestBarrio) {
        window.currentViewingNeighborhood = nearestBarrio;
        if (typeof window.loadPosts === "function") {
          window.loadPosts(nearestBarrio);
        } else {
          renderPostsFromCache();
        }
        window.updatePostsHeader(nearestBarrio);
        window.showToast(
          `Mostrando publicaciones del barrio ${nearestBarrio} según tu ubicación actual`,
          "success"
        );
        return;
      }

      // Fallback a modo "cerca de vos" ordenando por distancia
      window.currentViewingNeighborhood = "(cerca de vos)";

      window.postsCache.sort((a, b) => {
        if (!a.location && !b.location) return 0;
        if (!a.location) return 1;
        if (!b.location) return -1;

        const da = getDistanceKm(lat, lng, a.location.lat, a.location.lng);
        const db = getDistanceKm(lat, lng, b.location.lat, b.location.lng);
        return da - db;
      });

      renderPostsFromCache();
      window.updatePostsHeader("(cerca de vos)");
      window.showToast("Mostrando publicaciones más cercanas a tu ubicación", "success");
    },
    () => window.showToast("No se pudo obtener tu ubicación.", "error")
  );
};


/******************************************************
 * ABRIR DETALLE DE POST (Mini-menú del usuario)
 ******************************************************/
window.openPostDetail = function (postId, event) {
  const p = postsCache.find(x => x.id === postId);
  if (!p) return;

  // Siempre pasar el event para que el mini menú se posicione bien
  window.showUserMiniMenu(
    p.userId,
    p.userName || "Vecino",
    false,
    event
  );
};

/******************************************************
 * RENDER DESDE CACHE (Versión final + Contactar)
 ******************************************************/
function renderPostsFromCache() {
  const list = document.getElementById("posts-list");
  if (!list) return;

  list.innerHTML = "";

  let filtered = postsCache;

  // FILTRO BARRIO
  if (
    window.currentViewingNeighborhood &&
    window.currentViewingNeighborhood !== "TODOS" &&
    window.currentViewingNeighborhood !== "GLOBAL" &&
    window.currentViewingNeighborhood !== "(cerca de vos)"
  ) {
    filtered = filtered.filter(
      (p) => p.neighborhood === window.currentViewingNeighborhood
    );
  }

  // MIS PUBLICACIONES
  if (window.postFilter === "mine") {
    const uid = auth.currentUser?.uid;
    if (uid) filtered = filtered.filter((p) => p.userId === uid);
  }

  // RENDER
  for (const p of filtered) {
    const likesCount = Array.isArray(p.likes) ? p.likes.length : 0;
    const commentsCount = p.commentsCount || 0;

    const currentUser = auth.currentUser;
    const canEdit = currentUser && currentUser.uid === p.userId;

    const contactBtnLabel = p.recentlyContacted ? "Ya contactaste" : "Contactar";
    const contactBtnDisabledAttr = p.recentlyContacted ? "disabled" : "";
    const contactBtnClass = (p.recentlyContacted
      ? "text-gray-400 opacity-60 cursor-not-allowed"
      : "text-blue-600 hover:text-blue-700") + " text-xs underline mt-2";

    list.innerHTML += `
      <div class="card cursor-pointer"
           onclick="window.openPostDetail('${p.id}', event)">

        <div class="flex items-center justify-between">
          <span class="font-semibold text-blue-600 underline"
                onclick="event.stopPropagation(); window.showUserMiniMenu('${p.userId}', '${p.userName || "Vecino"}', false, event)">
            ${p.userName || "Vecino"}
          </span>
          <span class="text-[10px] text-gray-500">${formatDate(p.createdAt)}</span>
        </div>

        <p class="text-sm mt-2">${p.text || ""}</p>
        ${canEdit ? `
        <button
          class="text-[11px] text-gray-500 underline mt-1"
          onclick="event.stopPropagation(); window.editPost('${p.id}')"
        >
          Editar publicación
        </button>
        ` : ""}

        <p class="text-xs text-purple-700 font-semibold mt-1">
           Enviado desde Barrio: ${p.neighborhood || "Sin especificar"}
        </p>
<!-- BOTÓN CONTACTAR -->
<button
  class="${contactBtnClass}"
  onclick="event.stopPropagation(); window.contactFromPost('${p.id}', '${p.userId}', this)"
  ${contactBtnDisabledAttr}
>
  ${contactBtnLabel}
</button>
        <!-- ACCIONES (LIKE + COMENTARIOS) -->
        <div class="flex items-center gap-4 mt-3 text-sm"
             onclick="event.stopPropagation()">

          <!-- LIKE -->
          <button onclick="window.toggleLike('${p.id}')"
                  class="text-gray-600 hover:text-blue-600 flex items-center gap-1">
            <i class="fa-regular fa-thumbs-up"></i>
            <span>${likesCount}</span>
          </button>

          <!-- COMENTARIOS -->
          <button onclick="window.openComments('${p.id}')"
                  class="text-gray-600 hover:text-blue-600 flex items-center gap-1">
            <i class="fa-regular fa-comment"></i>
            <span>${commentsCount}</span>
          </button>
        </div>

        <!-- ZONA DE COMENTARIOS (oculta al inicio) -->
        <div id="comments-${p.id}" class="hidden mt-3"></div>

      </div>
    `;
  }
}

/******************************************************
 * MINI-MENÚ DEL USUARIO (PERFIL / CONTACTO / VER SERVICIOS)
 ******************************************************/
window.showUserMiniMenu = function (userId, userName, isProvider = false, event) {
  const menu = document.getElementById("user-mini-menu");
  if (!menu) return;

  // Texto del nombre
  document.getElementById("mini-menu-username").innerText = userName || "Vecino";

  // Guardar usuario seleccionado
  window.currentMiniMenuTarget = userId;

  // Posicionar en el click
  const x = event?.pageX || 100;
  const y = event?.pageY || 100;

  menu.style.left = x + "px";
  menu.style.top = y + "px";

  menu.classList.remove("hidden");
};

// Ocultar mini menú al click afuera
window.addEventListener("click", (e) => {
  const menu = document.getElementById("user-mini-menu");
  if (!menu) return;
  if (!menu.contains(e.target)) {
    menu.classList.add("hidden");
  }
});


/******************************************************
 * ACTUALIZAR ENCABEZADO DEL MURO
 ******************************************************/
window.updatePostsHeader = function (neighborhood) {
  const header = document.getElementById("posts-header-title");
  const viewLabel = document.getElementById("viewing-barrio");
  const userLoc = document.getElementById("user-location-label");

  const myBarrio = currentUserProfile?.neighborhood || "Sin barrio";
  const myAddress = currentUserProfile?.address || "";

  // Texto: TU UBICACIÓN
  if (userLoc) {
    userLoc.innerText = `Tu barrio: ${myBarrio}${myAddress ? " — " + myAddress : ""}`;
  }

  // Texto: FILTRO ACTUAL
  if (!viewLabel) return;

  if (!neighborhood || neighborhood === "GLOBAL" || neighborhood === "TODOS") {
    viewLabel.innerText = "Viendo publicaciones de: Todos";
  } else if (neighborhood === "(cerca de vos)") {
    viewLabel.innerText = "Viendo publicaciones cerca de vos";
  } else {
    viewLabel.innerText = `Viendo publicaciones de: ${neighborhood}`;
  }
};

/******************************************************
 * LOAD POSTS — SISTEMA PRINCIPAL
 ******************************************************/
window.loadPosts = (barrioFilter = null) => {
  const finalFilter = barrioFilter || window.currentViewingNeighborhood || null;

  let postsQuery = query(
    collection(db, "posts"),
    orderBy("createdAt", "desc"),
    limit(20)
  );

  // Aplicar filtro de barrio si corresponde
  if (
    finalFilter &&
    finalFilter !== "GLOBAL" &&
    finalFilter !== "TODOS" &&
    finalFilter !== "(cerca de vos)"
  ) {
    postsQuery = query(
      postsQuery,
      where("neighborhood", "==", finalFilter)
    );
  }


  // SUSCRIPCIÓN EN TIEMPO REAL
  onSnapshot(postsQuery, async (snapshot) => {

    // Reiniciar cache
    window.postsCache = [];

    snapshot.forEach((docSnap) => {
      window.postsCache.push({
        id: docSnap.id,
        ...docSnap.data()
      });
    });

    try {
      if (typeof window.markPostsRecentlyContacted === "function") {
        await window.markPostsRecentlyContacted();
      }
    } catch (e) {
      console.error("Error marcando contactos recientes en posts:", e);
    }

    // Render final
    renderPostsFromCache();

    // Guardar barrio actual
    window.currentViewingNeighborhood = finalFilter;

    // Actualizar encabezado visual
    window.updatePostsHeader(finalFilter);
  });
};



// ======================================================
// CONTROLADOR DEL FILTRO
// ======================================================
window.setPostFilter = function (type) {
  postFilter = type; // "all" | "mine"
  renderPostsFromCache();
};
window.showAllNeighborhoods = function () {
  window.currentViewingNeighborhood = "TODOS";
  if (window.loadPosts) {
    window.loadPosts("TODOS");
  }
  window.updatePostsHeader("TODOS");
  window.showToast("Mostrando todas las publicaciones");
};


// ======================================================
// LIKE / COMENTARIOS / REPORTES (SIN CAMBIOS ESTRUCTURALES)
// ======================================================
window.toggleLike = async function (postId) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para reaccionar");

  const ref = doc(db, "posts", postId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const likes = snap.data().likes || [];
  const already = likes.includes(user.uid);

  await updateDoc(ref, {
    likes: already ? arrayRemove(user.uid) : arrayUnion(user.uid)
  });

  const post = snap.data();
  if (!already && post.userId && post.userId !== user.uid) {
    await addDoc(collection(db, "notifications"), {
      userId: post.userId,
      type: "post_like",
      fromUserId: user.uid,
      message: `${getCurrentUserDisplayName()} le dio like a tu publicación`,
      createdAt: serverTimestamp(),
      seen: false
    });
  }
};

window.openComments = function (postId) {
  const wrap = document.getElementById(`comments-${postId}`);
  if (!wrap) return;

  const wasHidden = wrap.classList.contains("hidden");
  wrap.classList.toggle("hidden");
  if (!wasHidden) return;

  const q = query(
    collection(db, "posts", postId, "comments"),
    orderBy("createdAt", "asc")
  );

  onSnapshot(q, (snap) => {
    wrap.innerHTML = `
      <div class="mt-2">
        <input id="comment-input-${postId}" class="input text-sm mb-2"
               placeholder="Escribí un comentario..." />
        <button class="btn text-xs px-2 py-1"
                onclick="window.sendComment('${postId}')">
          Comentar
        </button>
      </div>
    `;

    snap.forEach((c) => {
      const d = c.data();
      wrap.innerHTML += `
        <div class="border-t py-1 text-sm">
          <b>${d.userName}</b>: ${d.text}
        </div>
      `;
    });
  });
};

window.sendComment = async function (postId) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para comentar");

  const input = document.getElementById(`comment-input-${postId}`);
  const text = input.value.trim();
  if (!text) return;

  await addDoc(collection(db, "posts", postId, "comments"), {
    userId: user.uid,
    userEmail: user.email,
    userName: getCurrentUserDisplayName(),
    text,
    createdAt: serverTimestamp()
  });

  input.value = "";

  const postSnap = await getDoc(doc(db, "posts", postId));
  if (!postSnap.exists()) return;
  const post = postSnap.data();

  if (post.userId && post.userId !== user.uid) {
    const fromName = getCurrentUserDisplayName();
const fromIsProvider = !!(currentUserProfile && currentUserProfile.isProvider);
const postText = post.text || "";
const safeTitle = postText && postText.trim().length
  ? postText.trim().slice(0, 80)
  : "Publicación sin título";

await addDoc(collection(db, "notifications"), {
  userId: post.userId,
  type: "post_comment",
  fromUserId: user.uid,
  fromUserName: fromName,
  fromIsProvider,
  postId,
  postText: postText || "",
  message: `${fromName} comentó tu publicación: "${safeTitle}"`,
  createdAt: serverTimestamp(),
  seen: false
});
  }
};

window.editPost = async function (postId) {
  const ref = doc(db, "posts", postId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const p = snap.data();
  const user = auth.currentUser;
  if (!user || p.userId !== user.uid)
    return window.showToast("Solo el autor puede editar esta publicación");

  const newText = prompt("Editar publicación:", p.text);
  if (!newText) return;

  await updateDoc(ref, {
    text: newText.trim(),
    updatedAt: serverTimestamp()
  });

  showToast("Publicación actualizada");
};

window.deletePost = async function (postId) {
  const ref = doc(db, "posts", postId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const p = snap.data();
  const user = auth.currentUser;
  if (!user || p.userId !== user.uid)
    return window.showToast("Solo el autor puede borrar esta publicación");

  if (!confirm("¿Seguro que querés borrar esta publicación?")) return;

  await deleteDoc(ref);
  showToast("Publicación borrada");
};

window.reportPost = async function (postId) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para reportar.");

  const reason = prompt("¿Motivo del reporte?");
  if (!reason) return;

  await addDoc(collection(db, "reports"), {
    postId,
    reporterId: user.uid,
    reason,
    createdAt: serverTimestamp()
  });

  showToast("Reporte enviado.");
};

// ======================================================
// NUEVO: contactFromPost (NO abre chat) — Compatible con sección 12
// ======================================================

window.contactFromPost = async function (postId, ownerId, btnEl) {
  const user = auth.currentUser;
  if (!user) {
    window.showToast("Debés iniciar sesión para contactar vecinos.");
    return;
  }

  try {
    // Verificar si ya se contactó a este vecino en las últimas 24 horas
    const q = query(
      collection(db, "contactRequests"),
      where("requesterId", "==", user.uid),
      where("targetId", "==", ownerId),
      orderBy("createdAt", "desc")
    );
    const snapLast = await getDocs(q);
    const lastDoc = snapLast.docs[0];

    if (lastDoc) {
      const data = lastDoc.data();
      if (data && data.createdAt && data.createdAt.toMillis) {
        const lastMs = data.createdAt.toMillis();
        const nowMs = Date.now();
        const diffMs = nowMs - lastMs;
        const hours = diffMs / (1000 * 60 * 60);

        if (hours < 24) {
          window.showToast(
            "Ya contactaste a este vecino hace menos de 24 horas.",
            "info"
          );
          if (btnEl) {
            btnEl.textContent = "Ya contactaste";
            btnEl.classList.remove("text-blue-600");
            btnEl.classList.add(
              "text-gray-400",
              "opacity-60",
              "cursor-not-allowed"
            );
            btnEl.disabled = true;
          }
          return;
        }
      }
    }

    const snap = await getDoc(doc(db, "posts", postId));
    const post = snap.exists() ? snap.data() : null;

    await addDoc(collection(db, "contactRequests"), {
      requesterId: user.uid,
      requesterName: getCurrentUserDisplayName(),
      targetId: ownerId,
      targetName: post?.userName || "Vecino",
      postId,
      postText: post?.text || "",
      status: "Pendiente",
      createdAt: serverTimestamp()
    });

    const fromName = getCurrentUserDisplayName();
const fromIsProvider = !!(currentUserProfile && currentUserProfile.isProvider);

// Intento recuperar texto del post para enriquecer mensaje
let postText = "";
try {
  const postSnap = await getDoc(doc(db, "posts", postId));
  if (postSnap.exists()) {
    const postData = postSnap.data();
    postText = postData.text || postData.title || "";
  }
} catch (e) {
  console.warn("No se pudo leer el post para la notificación de contacto", e);
}

const safeTitle = postText && postText.trim().length
  ? postText.trim().slice(0, 80)
  : "Publicación sin título";

await addDoc(collection(db, "notifications"), {
  userId: ownerId,
  type: "contact_requested",
  fromUserId: user.uid,
  fromUserName: fromName,
  fromIsProvider,
  postId: postId,
  postText: postText || "",
  message: `${fromName} quiere contactarte por el post: "${safeTitle}"`,
  createdAt: serverTimestamp(),
  seen: false
});

    if (btnEl) {
      btnEl.textContent = "Solicitud enviada";
      btnEl.classList.remove("text-blue-600");
      btnEl.classList.add(
        "text-gray-400",
        "opacity-60",
        "cursor-not-allowed"
      );
      btnEl.disabled = true;
    }

    showToast("Solicitud enviada. El vecino deberá aceptarla.");
  } catch (e) {
    console.error("Error enviando solicitud de contacto desde post:", e);
    window.showToast("Ocurrió un error al enviar la solicitud.", "error");
  }
};
/******************************************************
 * 9.5) NUEVO: SECCIÓN OBJETOS PERDIDOS Y ENCONTRADOS
 ******************************************************/
window.loadLostAndFound = function() {
    const list = document.getElementById("lost-found-list");
    if(!list) return;

    const q = query(collection(db, "lost_found"), orderBy("createdAt", "desc"), limit(30));
    
    onSnapshot(q, (snap) => {
        list.innerHTML = "";
        if(snap.empty) {
            list.innerHTML = `<p class="text-center text-gray-500 col-span-full">No hay objetos reportados.</p>`;
            return;
        }

        snap.forEach(docSnap => {
            const d = docSnap.data();
            const id = docSnap.id;
            const isOwner = auth.currentUser && auth.currentUser.uid === d.userId;
            const isResolved = d.status === "Encontrado" || d.status === "Resuelto";
            
            list.innerHTML += `
            <div class="card ${isResolved ? 'opacity-60 bg-gray-50' : ''}">
                <div class="flex justify-between">
                    <span class="chip ${d.type === 'Perdido' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'} font-bold">
                        ${(d.type || d.category || 'Aviso').toString().toUpperCase()}
                    </span>
                    ${isResolved ? '<span class="text-green-600 font-bold text-xs">¡RESUELTO!</span>' : ''}
                </div>
                <img src="${d.imageUrl || 'https://placehold.co/300x200?text=Sin+Foto'}" class="w-full h-40 object-cover rounded my-2">
                <h4 class="font-bold">${d.title}</h4>
                <p class="text-xs text-gray-600 mb-2">${d.description}</p>
                <p class="text-xs text-gray-500 mb-2"><i class="fa-solid fa-location-dot"></i> ${d.neighborhood || 'Barrio desconocido'}</p>
                
                ${isOwner && !isResolved ? 
                  `<button class="btn w-full bg-green-600 text-xs text-white" onclick="window.resolveLostFound('${id}')">Marcar como Resuelto</button>` : 
                  (!isOwner && !isResolved ? `<button class="btn w-full bg-blue-600 text-xs text-white" onclick="window.contactLostFound('${d.userId}', '${d.title}')">Contactar</button>` : '')
                }
            </div>`;
        });
    });
}

window.publishLostFound = async function() {
    const user = auth.currentUser;
    if(!user) return window.showToast("Iniciá sesión.");

    const title = prompt("¿Qué objeto/mascota es? (Título corto)");
    if(!title) return;
    const type = confirm("¿Lo perdiste? Aceptar = SI (Perdido), Cancelar = NO (Encontré algo)") ? "Perdido" : "Encontrado";
    const desc = prompt("Descripción (Color, lugar, fecha):");
    
    // Simple manejo de imagen via prompt url o genérico por ahora para agilizar, idealmente usar input file
    // Usamos el input file del post para reutilizar lógica si se quisiera, o un prompt simple
    // Aquí simplificaremos usando la lógica de subir archivo si existe un input específico en esa vista
    // Para este ejemplo, asumimos que reutilizan el modal de post o uno nuevo. Haremos un flujo simple:
    
    const lfFileInput = document.getElementById("lf-file-input"); // Necesario agregar en HTML
    let imageUrl = null;
    if(lfFileInput && lfFileInput.files[0]) {
        imageUrl = await uploadImageFile(lfFileInput.files[0]);
    }

    await addDoc(collection(db, "lost_found"), {
        userId: user.uid,
        type: type,
        title: title,
        description: desc || "",
        imageUrl: imageUrl || null,
        neighborhood: currentUserProfile?.neighborhood || "General",
        status: "Abierto", // o Resuelto
        createdAt: serverTimestamp()
    });
    
    if(lfFileInput) lfFileInput.value = "";
    showToast("Reporte publicado en Objetos Perdidos");
}

window.resolveLostFound = async function(id) {
    if(!confirm("¿Se solucionó este caso?")) return;
    await updateDoc(doc(db, "lost_found", id), { status: "Resuelto" });
}

window.contactLostFound = async function(ownerId, title) {
    const user = auth.currentUser;
    if(!user) return window.showToast("Iniciá sesión");

    // 🚫 Bloqueo de auto-contacto en objetos perdidos/encontrados
    if (user.uid === ownerId) {
        return window.showToast("No podés contactarte con vos mismo por tu propio aviso.");
    }

    const chatId = await getOrCreateChat(ownerId);
    await addDoc(collection(db, "chats", chatId, "messages"), {
        senderId: user.uid,
        text: `Hola, te contacto por el objeto: ${title}`,
        createdAt: serverTimestamp()
    });

    window.openChat(chatId, ownerId);
    showView("chat-view");
}


/******************************************************
 * 9.6) NUEVO: EVENTOS VECINALES (AGENDA)
 ******************************************************/
window.loadNeighborhoodEvents = function() {
    const list = document.getElementById("events-list");
    if(!list) return;

    const q = query(collection(db, "events"), orderBy("dateIso", "asc")); // Ordenar por fecha de evento
    
    onSnapshot(q, (snap) => {
        list.innerHTML = "";
        if(snap.empty) {
            list.innerHTML = `<p class="text-center text-gray-500">No hay eventos próximos.</p>`;
            return;
        }
        
        const now = new Date().toISOString();

        snap.forEach(docSnap => {
            const ev = docSnap.data();
            if(ev.dateIso < now) return; // No mostrar eventos pasados

            const user = auth.currentUser;
            const isGoing = user && (ev.attendees || []).includes(user.uid);
            
            list.innerHTML += `
            <div class="card border-l-4 border-purple-500">
                <div class="flex justify-between items-start">
                    <div>
                        <h4 class="font-bold text-lg">${ev.title}</h4>
                        <p class="text-sm text-purple-700 font-semibold"><i class="fa-regular fa-calendar"></i> ${formatFutureDate(ev.dateIso)}</p>
                        <p class="text-xs text-gray-600 mt-1"><i class="fa-solid fa-map-pin"></i> ${ev.location || 'Lugar a definir'}</p>
                        <p class="text-sm mt-2">${ev.description}</p>
                    </div>
                    <div class="text-center bg-gray-100 p-2 rounded">
                         <span class="block text-xl font-bold">${(ev.attendees || []).length}</span>
                         <span class="text-[10px] uppercase">Asistirán</span>
                    </div>
                </div>
                <div class="mt-3 pt-2 border-t flex gap-2">
                    <button class="btn w-full ${isGoing ? 'bg-red-100 text-red-600' : 'bg-purple-600 text-white'}" 
                            onclick="window.toggleEventAttendance('${docSnap.id}')">
                        ${isGoing ? 'No iré' : '¡Asistiré!'}
                    </button>
                </div>
            </div>`;
        });
    });
}

window.createEvent = async function() {
    const user = auth.currentUser;
    if(!user) return window.showToast("Iniciá sesión.");
    if(!currentUserProfile.isProvider) {
         // Opcional: restringir creación de eventos solo a proveedores o usuarios verificados, 
         // por ahora lo dejamos libre o advertimos.
    }

    const title = prompt("Nombre del evento (ej: Reunión Consorcio):");
    if(!title) return;
    const desc = prompt("Descripción del evento:");
    // Idealmente usar un input type="datetime-local" en un modal.
    // Simularemos con prompt para este formato single-file si no existe el modal HTML.
    // Para robustez, asumimos que hay un modal #create-event-modal en el HTML extendido, 
    // o usamos inputs simples si se agregan.
    
    // Fallback simple: Fecha de mañana por defecto si no hay UI compleja
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateIso = tomorrow.toISOString(); 

    await addDoc(collection(db, "events"), {
        creatorId: user.uid,
        creatorName: getCurrentUserDisplayName(),
        title,
        description: desc || "",
        dateIso: dateIso, // Guardar string ISO para ordenamiento facil
        location: currentUserProfile?.neighborhood || "En el barrio",
        attendees: [user.uid],
        createdAt: serverTimestamp()
    });
    showToast("Evento creado");
}

window.toggleEventAttendance = async function(eventId) {
    const user = auth.currentUser;
    if(!user) return window.showToast("Iniciá sesión");

    const ref = doc(db, "events", eventId);
    const snap = await getDoc(ref);
    if(!snap.exists()) return;

    const attendees = snap.data().attendees || [];
    const isIn = attendees.includes(user.uid);

    await updateDoc(ref, {
        attendees: isIn ? arrayRemove(user.uid) : arrayUnion(user.uid)
    });
    showToast(isIn ? "Ya no asistirás" : "¡Te anotaste!");
}


/******************************************************
 * 10) SERVICIOS + BUSCADOR + CRUD
 ******************************************************/
window.openAddServiceModal = function (serviceId = null) {
  editingServiceId = serviceId;
  const modal = document.getElementById("add-service-modal");
  if (!modal) return;

  const titleInput = document.getElementById("service-title");
  const descInput = document.getElementById("service-description");
  const priceInput = document.getElementById("service-price");
  const catInput = document.getElementById("service-category-modal");
  const addrInput = document.getElementById("service-address");
  const allCityCheckbox = document.getElementById("service-serves-all");

  if (!serviceId) {
    // Crear
    titleInput.value = "";
    descInput.value = "";
    priceInput.value = "";
    catInput.value = "";
    addrInput.value = currentUserProfile?.address || "";
    allCityCheckbox.checked = false;
  } else {
    // Editar
    const svc = allServices.find((s) => s.id === serviceId);
    if (svc) {
      titleInput.value = svc.title || "";
      descInput.value = svc.description || "";
      priceInput.value = svc.price ?? "";
      catInput.value = svc.category || "";
      addrInput.value = svc.address || "";
      allCityCheckbox.checked = !!svc.servesAllCity;
    }
  }

  modal.classList.remove("hidden");
};

window.saveService = async function () {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión");
  if (!currentUserProfile?.isProvider) return window.showToast("Debes ser proveedor registrado.");

  const title = document.getElementById("service-title").value.trim();
  const desc = document.getElementById("service-description").value.trim();
  const priceValue = document.getElementById("service-price").value;
  const price = priceValue ? Number(priceValue) : null;
  const category = document.getElementById("service-category-modal").value.trim();
  const address = document.getElementById("service-address").value.trim();
  const servesAllCity = document.getElementById("service-serves-all").checked;

  if (!title || !desc) return window.showToast("Completá título y descripción");

  const providerNeighborhood =
    currentUserProfile?.neighborhood || lastProfileLocation?.neighborhood || null;

  const data = {
    providerId: user.uid, 
    title,
    description: desc,
    price: isNaN(price) ? null : price,
    category,
    address,
    neighborhood: providerNeighborhood,
    servesAllCity,
    updatedAt: serverTimestamp()
  };

  if (!editingServiceId) {
    data.createdAt = serverTimestamp();
    await addDoc(collection(db, "services"), data);
    showToast("Servicio publicado");
  } else {
    const ref = doc(db, "services", editingServiceId);
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data().providerId === user.uid) {
      await updateDoc(ref, data);
      showToast("Servicio actualizado");
    } else {
      window.showToast("No tenés permiso para editar este servicio");
    }
  }

  if (providerNeighborhood) {
    const slug = providerNeighborhood.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-");
    await setDoc(doc(db, "neighborhoods", slug), {
      name: providerNeighborhood,
      updatedAt: serverTimestamp()
    });
  }

  document.getElementById("add-service-modal").classList.add("hidden");
  editingServiceId = null;
};

window.deleteService = async function (serviceId) {
  const user = auth.currentUser;
  if (!user) return;

  const ref = doc(db, "services", serviceId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const s = snap.data();
  if (s.providerId !== user.uid) {
    return window.showToast("Solo el proveedor puede borrar este servicio");
  }

  if (!confirm("¿Seguro que querés borrar este servicio?")) return;
  await deleteDoc(ref);
  showToast("Servicio borrado");
};

function renderServices(services) {
  const list = document.getElementById("services-list");
  list.innerHTML = "";
  if (!services.length) {
    list.innerHTML =
      `<p class="text-center text-gray-500 col-span-full">No hay servicios publicados</p>`;
    return;
  }

  services.forEach((s) => {
    const user = auth.currentUser;
    const isOwner = user && user.uid === s.providerId;
    const barrio = s.neighborhood ? `Barrio: ${s.neighborhood}` : "";

    list.innerHTML += `
      <div class="card hover:shadow-xl transition cursor-pointer"
           onclick="window.openServiceDetails('${s.id}')">
        <h3 class="text-lg font-semibold mb-1">${s.title}</h3>
        <p class="text-sm text-slate-500 mb-1">${s.category || ""}</p>
        <p class="text-sm text-slate-700 mb-1">${s.description || ""}</p>
        <p class="text-xs text-slate-500 mb-1">${s.address || ""}</p>
        <p class="text-xs text-slate-500 mb-2">${barrio}</p>
        <div class="flex flex-wrap justify-between items-center gap-2">
          <span class="chip chip-soft">ARS ${s.price ?? "A cotizar"}</span>
          <div class="flex gap-2">
            <button class="btn bg-emerald-600 text-xs px-3 py-1"
                    onclick="event.stopPropagation(); window.requestService('${s.id}')">
              Solicitar
            </button>
            ${
              isOwner
                ? `<button class="text-xs text-blue-600 underline"
                           onclick="event.stopPropagation(); window.openAddServiceModal('${s.id}')">
                     Editar
                   </button>
                   <button class="text-xs text-red-600 underline"
                           onclick="event.stopPropagation(); window.deleteService('${s.id}')">
                     Borrar
                   </button>`
                : ""
            }
          </div>
        </div>
      </div>
    `;
  });
}

function loadExploreServices() {
  const qServices = query(collection(db, "services"), orderBy("createdAt", "desc"));
  onSnapshot(qServices, (snap) => {
    allServices = [];
    snap.forEach((docSnap) => {
      allServices.push({ id: docSnap.id, ...docSnap.data() });
    });
    renderServices(allServices);
  });
}
window.loadExploreServices = loadExploreServices;


window.openServiceDetails = async function (serviceId) {
  try {
    const snap = await getDoc(doc(db, "services", serviceId));
    if (!snap.exists()) return;
    const s = snap.data();

    // Guardamos contexto global para la solicitud
    window.currentServiceDetailId = serviceId;
    window.currentServiceProviderId = s.providerId || null;

    const modal = document.getElementById("service-detail-modal");
    if (!modal) {
      console.warn("No se encontró el modal de detalle de servicio");
      window.showToast && window.showToast("No se pudo abrir el detalle del servicio", "error");
      return;
    }

    const titleEl = document.getElementById("service-detail-title");
    const categoryEl = document.getElementById("service-detail-category");
    const descEl = document.getElementById("service-detail-description");
    const priceEl = document.getElementById("service-detail-price");
    const addressEl = document.getElementById("service-detail-address");
    const neighborhoodEl = document.getElementById("service-detail-neighborhood");
    const metaEl = document.getElementById("service-detail-meta");
    const providerEl = document.getElementById("service-detail-provider");

    if (titleEl) titleEl.innerText = s.title || "Servicio";
    if (categoryEl) categoryEl.innerText = s.category || "Sin categoría";
    if (descEl) descEl.innerText = s.description || "Sin descripción detallada";
    if (priceEl) {
      if (s.price != null && s.price !== "") {
        priceEl.innerText = `ARS ${s.price}`;
      } else {
        priceEl.innerText = "A cotizar";
      }
    }
    if (addressEl) addressEl.innerText = s.address || "Dirección no especificada";
    if (neighborhoodEl) neighborhoodEl.innerText = s.neighborhood || "Barrio no especificado";

    if (metaEl) {
      const metaBits = [];
      if (s.servesAllCity) metaBits.push("Trabaja en toda la ciudad");
      if (s.isAvailable === false) metaBits.push("No disponible actualmente");
      metaEl.innerText = metaBits.join(" · ");
    }

    if (providerEl) {
      try {
        if (s.providerId) {
          const providerSnap = await getDoc(doc(db, "users", s.providerId));
          if (providerSnap.exists()) {
            const pdata = providerSnap.data();
            const name =
              pdata.displayName ||
              pdata.fullName ||
              pdata.name ||
              pdata.email ||
              "Proveedor";
            providerEl.innerText = name;
          } else {
            providerEl.innerText = "Proveedor";
          }
        } else {
          providerEl.innerText = "Proveedor";
        }
      } catch (e) {
        console.warn("Error cargando proveedor del servicio", e);
        providerEl.innerText = "Proveedor";
      }
    }

    modal.classList.remove("hidden");
  } catch (e) {
    console.error("openServiceDetails error", e);
    window.showToast && window.showToast("No se pudo cargar el detalle del servicio", "error");
  }
};

window.closeServiceDetailModal = function () {
  const modal = document.getElementById("service-detail-modal");
  if (modal) modal.classList.add("hidden");
};

window.handleServiceDetailRequest = function () {
  // Desde el modal PRO abrimos el modal de descripción de pedido
  const requestModal = document.getElementById("request-description-modal");
  if (!window.currentServiceDetailId || !requestModal) {
    window.showToast && window.showToast("No se pudo preparar la solicitud", "error");
    return;
  }
  requestModal.classList.remove("hidden");
};


window.requestService = async function (serviceId) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para solicitar servicios");

  const sSnap = await getDoc(doc(db, "services", serviceId));
  if (!sSnap.exists()) return;

  const s = sSnap.data();
  if (s.providerId === user.uid) {
    return window.showToast("No podés solicitar tu propio servicio");
  }

  selectedServiceForRequest = serviceId;
  document.getElementById("create-request-modal")?.classList.remove("hidden");
};

function applyServiceSearch() {
  const qText = document.getElementById("search-query").value.trim().toLowerCase();
  const cat = document.getElementById("search-category").value.trim().toLowerCase();
  const nb = document.getElementById("search-neighborhood").value.trim().toLowerCase();

  let filtered = [...allServices];

  if (qText) {
    filtered = filtered.filter((s) =>
      (s.title || "").toLowerCase().includes(qText) ||
      (s.description || "").toLowerCase().includes(qText) ||
      (s.address || "").toLowerCase().includes(qText)
    );
  }
  if (cat) {
    filtered = filtered.filter((s) =>
      (s.category || "").toLowerCase().includes(cat)
    );
  }
  if (nb) {
    filtered = filtered.filter((s) =>
      (s.neighborhood || "").toLowerCase() === nb
    );
  }

  renderServices(filtered);
}
window.applyServiceSearch = applyServiceSearch;

/******************************************************
 * 11) CHAT EN TIEMPO REAL
 ******************************************************/
async function getOrCreateChat(otherUserId) {
  const user = auth.currentUser;
  if (!user) throw new Error("No logueado");

  const qChats = query(
    collection(db, "chats"),
    where("participants", "array-contains", user.uid)
  );
  const snap = await getDocs(qChats);

  let existing = null;
  snap.forEach((docSnap) => {
    const c = docSnap.data();
    if (c.participants && c.participants.includes(otherUserId)) {
      existing = docSnap.id;
    }
  });

  if (existing) return existing;

  const ref = await addDoc(collection(db, "chats"), {
    participants: [user.uid, otherUserId],
    lastMessage: "",
    lastMessageAt: serverTimestamp()
  });
  return ref.id;
}

window.openChatWithNeighbor = async function (otherUserId, otherUserName) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para chatear");
  if (user.uid === otherUserId) return window.showToast("No podés chatear con vos mismo.");
  
  showToast(`Abriendo chat con ${otherUserName || "Vecino"}...`);
  
  try {
    const chatId = await getOrCreateChat(otherUserId);
    window.openChat(chatId, otherUserId);
    window.showView("chat-view"); 
  } catch(e) {
    console.error("Error al iniciar chat:", e);
    window.showToast("No se pudo iniciar el chat.");
  }
}

function loadChatList() {
  const user = auth.currentUser;
  if (!user) return;

  const qChats = query(
    collection(db, "chats"),
    where("participants", "array-contains", user.uid),
    orderBy("lastMessageAt", "desc")
  );

  const chatList = document.getElementById("chat-list");

  onSnapshot(qChats, (snapshot) => {
    chatList.innerHTML = "";
    if (snapshot.empty) {
      chatList.innerHTML =
        `<p class="text-center text-gray-500">No tenés chats todavía</p>`;
      return;
    }

    const chatPromises = snapshot.docs.map(async (docSnap) => {
      const c = docSnap.data();
      const chatId = docSnap.id;
      const otherId = (c.participants || []).find((id) => id !== user.uid);
      let otherName = "Vecino";

      if (otherId) {
        const uSnap = await getDoc(doc(db, "users", otherId));
        if (uSnap.exists()) {
          const d = uSnap.data();
          otherName = d.name || d.email || otherName;
        }
      }
      
return `
  <div class="card cursor-pointer"
       onclick="window.openChat('${chatId}', '${otherId || ""}'); if (window.innerWidth < 768) mobileOpenChatUI();">
    <strong class="text-sm">
      <span class="cursor-pointer text-blue-600 underline"
            onclick="event.stopPropagation(); window.showUserMiniMenu('${otherId || ""}', '${otherName}', false, event)">
        ${otherName}
      </span>
    </strong>
    <p class="text-xs text-slate-500 mt-1">${c.lastMessage || "Sin mensajes"}</p>
  </div>


      `;
    });
    
    Promise.all(chatPromises).then(htmlArray => {
      chatList.innerHTML = htmlArray.join('');
    });
  });
}
window.loadChatList = loadChatList;

window.openChat = function (chatId, otherId) {
  currentChatId = chatId;
  currentChatPartnerId = otherId || null;

  document.getElementById("chat-header")?.classList.remove("hidden");
  document.getElementById("chat-input-wrapper")?.classList.remove("hidden");
  document.getElementById("chat-review-btn")?.classList.add("hidden"); 

  const msgWrap = document.getElementById("messages-container");
  msgWrap.innerHTML = `<p class="text-gray-400 text-center">Cargando mensajes...</p>`;

  const q = query(
    collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "asc")
  );

  onSnapshot(q, (snap) => {
    msgWrap.innerHTML = "";
    snap.forEach((m) => {
      const d = m.data();
      const mine = d.senderId === auth.currentUser?.uid;
      msgWrap.innerHTML += `
        <div class="${mine ? "text-right" : "text-left"}">
          <span class="inline-block px-3 py-2 rounded-lg ${
            mine ? "bg-blue-600 text-white" : "bg-gray-200 text-black"
          }">
            ${d.text}
          </span>
        </div>
      `;
    });
    msgWrap.scrollTop = msgWrap.scrollHeight;
  });
};

window.sendChatMessage = async function() {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para chatear");
  if (!currentChatId) return window.showToast("Seleccioná un chat");

  const input = document.getElementById("chat-message-input");
  const text = input.value.trim();
  if (!text) return;

  const chatRef = doc(db, "chats", currentChatId);
  const chatSnap = await getDoc(chatRef);
  const chatData = chatSnap.exists() ? chatSnap.data() : null;
  const otherId = (chatData?.participants || []).find((id) => id !== user.uid);

  await addDoc(collection(db, "chats", currentChatId, "messages"), {
    senderId: user.uid,
    text,
    createdAt: serverTimestamp()
  });

  await updateDoc(chatRef, {
    lastMessage: text,
    lastMessageAt: serverTimestamp()
  });

  if (otherId) {
    await addDoc(collection(db, "notifications"), {
      userId: otherId,
      type: "chat_message",
      fromUserId: user.uid,
      message: `${getCurrentUserDisplayName()} te envió un mensaje`,
      createdAt: serverTimestamp(),
      seen: false
    });
  }

  input.value = "";
}

/******************************************************
/******************************************************
 * 12) REQUESTS / TRABAJOS / CONTACTOS
 ******************************************************/
window.switchRequestsTab = function (mode) {
  const clientTab = document.getElementById("client-tab-btn");
  const providerTab = document.getElementById("provider-tab-btn");
  const contactTab = document.getElementById("contact-tab-btn");

  const clientList = document.getElementById("requests-client-list");
  const providerList = document.getElementById("requests-provider-list");
  const contactList = document.getElementById("requests-contact-list");

  setTabActive(clientTab, mode === "client");
  setTabActive(providerTab, mode === "provider");
  setTabActive(contactTab, mode === "contacts");

  clientList?.classList.add("hidden");
  providerList?.classList.add("hidden");
  contactList?.classList.add("hidden");

  if (mode === "client") {
    clientList?.classList.remove("hidden");
    loadRequests("client");
  } else if (mode === "provider") {
    providerList?.classList.remove("hidden");
    loadRequests("provider");
  } else {
    contactList?.classList.remove("hidden");
    loadContactRequests();
  }
};


async function loadRequests(mode) {
  const user = auth.currentUser;
  if (!user) return;

  const list =
    mode === "client"
      ? document.getElementById("requests-client-list")
      : document.getElementById("requests-provider-list");

  if (!list) return;

  list.innerHTML =
    `<p class="text-sm text-center text-gray-500">Cargando...</p>`;

  const field = mode === "client" ? "clientId" : "providerId";
  const qReq = query(
    collection(db, "requests"),
    where(field, "==", user.uid),
    orderBy("createdAt", "desc"),
    limit(50)
  );

  let snap;
  try {
    snap = await getDocs(qReq);
  } catch (e) {
    console.error("Error cargando requests", e);
    list.innerHTML =
      `<p class="text-sm text-center text-red-500">Error al cargar trabajos</p>`;
    return;
  }

  if (mode === "client") {
    requestsClientCache = [];
  } else {
    requestsProviderCache = [];
  }

  list.innerHTML = "";
  if (snap.empty) {
    list.innerHTML =
      `<p class="text-sm text-center text-gray-500">No hay trabajos aún</p>`;
    updateRequestsSummary();
    return;
  }

  snap.forEach((docSnap) => {
    const r = docSnap.data();
    const id = docSnap.id;
    const status = r.status || "Pendiente";
    const lowStatus = status.toLowerCase();

    const baseObj = { id, status, mode, ...r };
    if (mode === "client") {
      requestsClientCache.push(baseObj);
    } else {
      requestsProviderCache.push(baseObj);
    }

    let actionsHtml = "";

    if (mode === "provider") {
      const nextStates = ["Aceptada", "En Curso", "Completado", "Cancelado"];
      actionsHtml = `
        <div class="mt-3 flex flex-wrap gap-2">
          ${nextStates
            .map(
              (st) => `
            <button
              class="px-3 py-1 rounded-full border text-[11px] ${
                st === status
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-gray-50 text-gray-700 border-gray-200"
              }"
              onclick="window.updateRequestStatus('${id}','${st}')">
              ${st}
            </button>`
            )
            .join("")}
        </div>
      `;
    } else if (mode === "client") {
      if (status === "Completado" && r.providerId) {
        actionsHtml = `
          <button class="btn bg-purple-600 text-xs mt-3"
                  onclick="window.openReviewFor('${id}','${r.providerId || ""}','${r.serviceId || ""}')">
            Dejar reseña
          </button>
        `;
      } else if (status === "Pendiente") {
        actionsHtml = `
          <button class="btn bg-red-600 text-xs mt-3"
                  onclick="window.cancelRequest('${id}')">
            Cancelar
          </button>
        `;
      }
    }

    list.innerHTML += `
      <div class="card request-card" data-status="${lowStatus}">
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="text-[11px] text-gray-500 uppercase tracking-wide">
              ${
                mode === "client"
                  ? (r.providerName || "Proveedor")
                  : (r.clientName || "Cliente")
              }
            </p>
            <p class="mt-0.5 font-semibold text-gray-800">
              ${r.serviceTitle || "Solicitud"}
            </p>
          </div>
          <span class="text-[11px] px-2 py-1 rounded-full ${
            status === "Pendiente"
              ? "bg-yellow-50 text-yellow-700 border border-yellow-200"
              : status === "Aceptada" || status === "En Curso"
              ? "bg-blue-50 text-blue-700 border border-blue-200"
              : status === "Completado"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : status === "Cancelado"
              ? "bg-rose-50 text-rose-700 border border-rose-200"
              : "bg-gray-50 text-gray-600 border border-gray-200"
          }">
            ${status}
          </span>
        </div>

        <p class="text-[11px] text-slate-500 mt-1">${formatDate(r.createdAt)}</p>
        <p class="text-sm mt-2 text-gray-700">${r.details || ""}</p>
        ${actionsHtml}
      </div>
    `;
  });

  updateRequestsSummary();
}
window.loadRequests = loadRequests;

function updateRequestsSummary() {
  const normalize = (s) => (s || "").toLowerCase();
  const isOpenForClient = (s) =>
    ["pendiente", "aceptada", "en curso"].includes(normalize(s));
  const isInProgressForProvider = (s) =>
    ["aceptada", "en curso"].includes(normalize(s));

  const clientOpen = requestsClientCache.filter((r) =>
    isOpenForClient(r.status)
  ).length;

  const providerInProgress = requestsProviderCache.filter((r) =>
    isInProgressForProvider(r.status)
  ).length;

  const completed = [...requestsClientCache, ...requestsProviderCache].filter(
    (r) => normalize(r.status) === "completado"
  ).length;

  const newContacts = requestsContactsCache.filter(
    (r) => normalize(r.status) === "pendiente"
  ).length;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  };

  setVal("summary-client-open", clientOpen);
  setVal("summary-provider-inprogress", providerInProgress);
  setVal("summary-completed", completed);
  setVal("summary-new-contacts", newContacts);
}
window.updateRequestsSummary = updateRequestsSummary;

window.filterRequestsByStatus = function (statusKey) {
  const cards = document.querySelectorAll(
    "#requests-client-list .request-card, #requests-provider-list .request-card, #requests-contact-list .request-card"
  );

  const normalize = (s) => (s || "").toLowerCase();

  cards.forEach((card) => {
    const st = normalize(card.dataset.status);
    let show = true;

    if (statusKey === "pending") {
      show = st === "pendiente";
    } else if (statusKey === "active") {
      show = st === "aceptada" || st === "en curso";
    } else if (statusKey === "completed") {
      show = st === "completado";
    } else if (statusKey === "cancelled") {
      show = st === "cancelado";
    } else {
      show = true;
    }

    if (show) card.classList.remove("hidden");
    else card.classList.add("hidden");
  });
};



window.cancelRequest = async function (requestId) {
  const user = auth.currentUser;
  if (!user) return;

  const ref = doc(db, "requests", requestId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const r = snap.data();
  if (r.clientId !== user.uid) {
    return window.showToast("Solo el cliente puede cancelar la solicitud");
  }

  if (!confirm("¿Seguro que querés cancelar esta solicitud?")) return;
  await updateDoc(ref, {
    status: "Cancelado",
    updatedAt: serverTimestamp()
  });

  showToast("Solicitud cancelada");
};

window.openCreateRequestModal = function () {
  selectedServiceForRequest = null;
  document.getElementById("request-details").value = "";
  document.getElementById("create-request-modal")?.classList.remove("hidden");
};

window.closeCreateRequestModal = function () {
  document.getElementById("create-request-modal")?.classList.add("hidden");
};

window.sendRequest = async function () {
  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para enviar solicitudes");

  const details = document.getElementById("request-details").value.trim();
  if (!details) return window.showToast("Describí lo que necesitás");

  const clientName = getCurrentUserDisplayName(); 

  let providerId = null;
  let serviceTitle = "Solicitud general";
  let serviceId = null;
  let providerName = null; 

  if (selectedServiceForRequest) {
    const sSnap = await getDoc(doc(db, "services", selectedServiceForRequest));
    if (sSnap.exists()) {
      const s = sSnap.data();
      providerId = s.providerId || null;
      serviceTitle = s.title || serviceTitle;
      serviceId = selectedServiceForRequest;
      
      if (providerId) {
          const pSnap = await getDoc(doc(db, "users", providerId));
          if (pSnap.exists()) {
              const p = pSnap.data();
              providerName = p.name || p.email || "Proveedor Desconocido";
          }
      }
    }
  }

  await addDoc(collection(db, "requests"), {
    clientId: user.uid,
    clientName: clientName,
    providerId,
    providerName, 
    serviceId,
    serviceTitle,
    details,
    status: "Pendiente",
    createdAt: serverTimestamp()
  });

  if (providerId && providerId !== user.uid) {
    await addDoc(collection(db, "notifications"), {
      userId: providerId,
      type: "service_request",
      fromUserId: user.uid,
      message: `${clientName} envió una solicitud para tu servicio "${serviceTitle}"`, 
      createdAt: serverTimestamp(),
      seen: false
    });
  }

  document.getElementById("request-details").value = "";
  document.getElementById("create-request-modal")?.classList.add("hidden");
  selectedServiceForRequest = null;
  showToast("Solicitud enviada");
};

window.updateRequestStatus = async function (requestId, newStatus) {
  const user = auth.currentUser;
  if (!user) return;

  const ref = doc(db, "requests", requestId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const r = snap.data();
  if (r.providerId && r.providerId !== user.uid) {
    return window.showToast("Solo el proveedor puede cambiar el estado");
  }

  await updateDoc(ref, {
    status: newStatus,
    updatedAt: serverTimestamp()
  });

  if (r.clientId && r.clientId !== user.uid) {
    await addDoc(collection(db, "notifications"), {
      userId: r.clientId,
      type: "request_status",
      fromUserId: user.uid,
      message: `Tu solicitud "${r.serviceTitle || "Servicio"}" ahora está: ${newStatus}`,
      createdAt: serverTimestamp(),
      seen: false
    });
  }

  showToast("Estado actualizado a " + newStatus);
};

/******************************************************
 * 
// Marca en cache cuáles publicaciones fueron contactadas por el usuario
window.markPostsRecentlyContacted = async function () {
  try {
    const user = auth.currentUser;
    if (!user || !Array.isArray(window.postsCache)) return;

    // Tomamos solo contactos de las últimas 24 horas
    const sinceMs = Date.now() - 24 * 60 * 60 * 1000;
    const q = query(
      collection(db, "contactRequests"),
      where("requesterId", "==", user.uid),
      orderBy("createdAt", "desc")
    );

    const snap = await getDocs(q);
    const contactedTargets = new Set();

    snap.forEach((docSnap) => {
      const r = docSnap.data();
      if (!r || !r.targetId || !r.createdAt) return;
      try {
        const ts = r.createdAt.toMillis ? r.createdAt.toMillis() : null;
        if (ts && ts >= sinceMs) {
          contactedTargets.add(r.targetId);
        }
      } catch (e) {
        console.warn("Error procesando createdAt en contactRequests:", e);
      }
    });

    window.postsCache = window.postsCache.map((p) => {
      try {
        if (p && p.userId && contactedTargets.has(p.userId)) {
          return { ...p, recentlyContacted: true };
        }
      } catch (_) {}
      return { ...p, recentlyContacted: false };
    });
  } catch (e) {
    console.error("markPostsRecentlyContacted error:", e);
  }
};

CONTACT REQUESTS — NUEVO SISTEMA
 ******************************************************/

// 1.1 — Crear solicitud de contacto SIN abrir chat
window.contactFromPost = async function (postId, ownerId) {
  const user = auth.currentUser;
  if (!user) return window.showToast("Debés iniciar sesión para contactar vecinos.");

  const snap = await getDoc(doc(db, "posts", postId));
  const post = snap.exists() ? snap.data() : null;

  await addDoc(collection(db, "contactRequests"), {
    requesterId: user.uid,
    requesterName: getCurrentUserDisplayName(),
    targetId: ownerId,
    postId,
    postText: post?.text || "",
    status: "Pendiente",
    createdAt: serverTimestamp()
  });

  const fromName = getCurrentUserDisplayName();
const fromIsProvider = !!(currentUserProfile && currentUserProfile.isProvider);

// Intento recuperar texto del post para enriquecer mensaje
let postText = "";
try {
  const postSnap = await getDoc(doc(db, "posts", postId));
  if (postSnap.exists()) {
    const postData = postSnap.data();
    postText = postData.text || postData.title || "";
  }
} catch (e) {
  console.warn("No se pudo leer el post para la notificación de contacto", e);
}

const safeTitle = postText && postText.trim().length
  ? postText.trim().slice(0, 80)
  : "Publicación sin título";

await addDoc(collection(db, "notifications"), {
  userId: ownerId,
  type: "contact_requested",
  fromUserId: user.uid,
  fromUserName: fromName,
  fromIsProvider,
  postId: postId,
  postText: postText || "",
  message: `${fromName} quiere contactarte por el post: "${safeTitle}"`,
  createdAt: serverTimestamp(),
  seen: false
});

  showToast("Solicitud enviada. El vecino deberá aceptarla.");
};

// 1.2 — Aceptar contacto (AQUÍ se crea el chat)
window.acceptContact = async function (requestId, requesterId) {
  const user = auth.currentUser;
  if (!user) return;

  const chatId = await getOrCreateChat(requesterId);

  await updateDoc(doc(db, "contactRequests", requestId), {
    status: "En Proceso",
    chatId
  });

  await addDoc(collection(db, "notifications"), {
    userId: requesterId,
    type: "contact_accepted",
    fromUserId: user.uid,
    message: `${getCurrentUserDisplayName()} aceptó tu solicitud. Ya pueden chatear.`,
    createdAt: serverTimestamp(),
    seen: false
  });

  showToast("Contacto aceptado. Ya pueden chatear.");
  loadContactRequests();
};

// 1.3 — Marcar trabajo terminado
window.finishContactWork = async function (requestId, requesterId) {
  await updateDoc(doc(db, "contactRequests", requestId), {
    status: "Trabajo Terminado",
    finishedAt: serverTimestamp()
  });

  await addDoc(collection(db, "notifications"), {
    userId: requesterId,
    type: "work_finished",
    fromUserId: auth.currentUser.uid,
    message: `El trabajo ha sido marcado como terminado.`,
    createdAt: serverTimestamp(),
    seen: false
  });

  showToast("Trabajo marcado como terminado.");
  loadContactRequests();
};


async function loadContactRequests() {
  const user = auth.currentUser;
  if (!user) return;

  const list = document.getElementById("requests-contact-list");
  if (!list) return;
  list.innerHTML = `<p class="text-gray-500 text-center">Cargando...</p>`;

  try {
    const qReceived = query(
      collection(db, "contactRequests"),
      where("targetId", "==", user.uid),
      orderBy("createdAt", "desc")
    );

    const qSent = query(
      collection(db, "contactRequests"),
      where("requesterId", "==", user.uid),
      orderBy("createdAt", "desc")
    );

    const [snapReceived, snapSent] = await Promise.all([
      getDocs(qReceived),
      getDocs(qSent)
    ]);

    const received = [];
    snapReceived.forEach((docSnap) => {
      received.push({ id: docSnap.id, ...docSnap.data() });
    });

    const sent = [];
    snapSent.forEach((docSnap) => {
      sent.push({ id: docSnap.id, ...docSnap.data() });
    });

    const hasAny = received.length > 0 || sent.length > 0;
    list.innerHTML = "";

    // llenar cache para resumen
    requestsContactsCache = received.concat(sent);
    updateRequestsSummary();

    if (!hasAny) {
      list.innerHTML =
        `<p class="text-sm text-center text-gray-500">No tenés trabajos ni solicitudes por ahora.</p>`;
      return;
    }

    const renderStatusLabel = (status) => {
      if (status === "Pendiente") return "Pendiente";
      if (status === "En Proceso") return "En curso";
      if (status === "Trabajo Terminado") return "Completado";
      if (status === "Rechazado") return "Rechazado";
      return status || "";
    };

    const renderReceivedCard = (r) => {
      const id = r.id;
      const statusLabel = renderStatusLabel(r.status);
      const postText =
        r.postText && r.postText.length
          ? `${r.postText.slice(0, 100)}${
              r.postText.length > 100 ? "..." : ""
            }`
          : "";

      let actionsHtml = "";
      if (r.status === "Pendiente") {
        actionsHtml = `
          <div class="flex gap-2 mt-3">
            <button class="btn bg-gray-200 text-xs flex-1"
                    onclick="window.openUserProfile('${r.requesterId}')">
              Ver perfil
            </button>
            <button class="btn bg-green-600 text-xs flex-1"
                    onclick="window.acceptContact('${id}','${r.requesterId}')">
              Aceptar
            </button>
            <button class="btn bg-red-600 text-xs flex-1"
                    onclick="window.rejectContact('${id}')">
              Rechazar
            </button>
          </div>
        `;
      } else if (r.status === "En Proceso" && r.chatId) {
        actionsHtml = `
          <button class="btn bg-blue-600 text-xs mt-3 w-full"
                  onclick="window.openChat('${r.chatId}','${r.requesterId}')">
            Abrir chat
          </button>
          <button class="btn bg-emerald-600 text-xs mt-2 w-full"
                  onclick="window.finishContactWork('${id}','${r.requesterId}')">
            Marcar trabajo terminado
          </button>
        `;
      }

      const statusExtra =
        r.status === "Trabajo Terminado"
          ? `<p class="text-xs text-green-600 mt-2">Trabajo finalizado</p>`
          : r.status === "Rechazado"
          ? `<p class="text-xs text-red-500 mt-2">Solicitud rechazada</p>`
          : "";

      return `
        <div class="card">
          <div class="flex items-center justify-between">
            <strong>Solicitud de contacto</strong>
            <span class="text-[11px] px-2 py-[2px] rounded-full bg-slate-100 text-slate-700">
              ${statusLabel}
            </span>
          </div>
          <p class="text-sm mt-1"><b>${r.requesterName || "Vecino"}</b> quiere contactarte.</p>
          ${
            postText
              ? `<p class="text-xs text-gray-500 mt-1">Desde tu publicación:</p>
                 <p class="text-xs italic text-gray-700">${postText}</p>`
              : ""
          }
          <p class="text-[11px] text-gray-400 mt-1">${formatDate(r.createdAt)}</p>
          ${actionsHtml}
          ${statusExtra}
        </div>
      `;
    };

    const renderSentCard = (r) => {
      const statusLabel = renderStatusLabel(r.status);
      const postText =
        r.postText && r.postText.length
          ? `${r.postText.slice(0, 100)}${
              r.postText.length > 100 ? "..." : ""
            }`
          : "";

      return `
        <div class="card">
          <div class="flex items-center justify-between">
            <strong>Solicitud enviada</strong>
            <span class="text-[11px] px-2 py-[2px] rounded-full bg-slate-100 text-slate-700">
              ${statusLabel}
            </span>
          </div>
          <p class="text-sm mt-1">
            Solicitaste contacto a <b>${r.targetName || "Vecino"}</b>.
          </p>
          ${
            postText
              ? `<p class="text-xs text-gray-500 mt-1">Sobre la publicación:</p>
                 <p class="text-xs italic text-gray-700">${postText}</p>`
              : ""
          }
          <p class="text-[11px] text-gray-400 mt-1">${formatDate(r.createdAt)}</p>
        </div>
      `;
    };

    const byStatus = (items, status) =>
      items.filter((r) => (r.status || "Pendiente") === status);

    const sections = [
      {
        title: "Trabajos que te solicitaron — Pendientes",
        role: "received",
        items: byStatus(received, "Pendiente")
      },
      {
        title: "Trabajos que te solicitaron — En curso",
        role: "received",
        items: byStatus(received, "En Proceso")
      },
      {
        title: "Trabajos que te solicitaron — Completados",
        role: "received",
        items: byStatus(received, "Trabajo Terminado")
      },
      {
        title: "Trabajos que solicitaste — Pendientes",
        role: "sent",
        items: byStatus(sent, "Pendiente")
      },
      {
        title: "Trabajos que solicitaste — En curso",
        role: "sent",
        items: byStatus(sent, "En Proceso")
      },
      {
        title: "Trabajos que solicitaste — Completados",
        role: "sent",
        items: byStatus(sent, "Trabajo Terminado")
      }
    ];

    let anyRendered = false;

    sections.forEach((section) => {
      if (!section.items.length) return;
      anyRendered = true;
      list.innerHTML += `<h4 class="font-semibold mt-4 mb-2">${section.title}</h4>`;
      section.items.forEach((r) => {
        if (section.role === "received") {
          list.innerHTML += renderReceivedCard(r);
        } else {
          list.innerHTML += renderSentCard(r);
        }
      });
    });

    if (!anyRendered) {
      list.innerHTML =
        `<p class="text-sm text-center text-gray-500">No tenés trabajos pendientes, en curso ni completados aún.</p>`;
    }
  } catch (e) {
    console.error("Error cargando solicitudes de contacto/trabajos:", e);
    list.innerHTML =
      `<p class="text-sm text-center text-red-500">Ocurrió un error al cargar tus trabajos.</p>`;
  }
}

window.rejectContact = async function (requestId) {
  const user = auth.currentUser;
  if (!user) return;

  await updateDoc(doc(db, "contactRequests", requestId), {
    status: "Rechazado"
  });

  showToast("Solicitud rechazada.");
  loadContactRequests(); 
};

/******************************************************
 * 13) RESEÑAS / PERFIL DE USUARIO GENERAL
 ******************************************************/


async function renderUserServices(providerId, listEl) {
  listEl.innerHTML = `<p class="text-sm text-slate-500">Cargando servicios...</p>`;

  const qServices = query(
    collection(db, "services"), 
    where("providerId", "==", providerId),
    orderBy("createdAt", "desc")
  );

  const snap = await getDocs(qServices);
  listEl.innerHTML = `<h5 class="font-semibold mt-3 mb-2">Servicios ofrecidos:</h5>`;

  if (snap.empty) {
    listEl.innerHTML += `<p class="text-sm text-slate-500">No tiene servicios publicados.</p>`;
    return;
  }

  snap.forEach(docSnap => {
    const s = docSnap.data();
    const sid = docSnap.id;
    const shortDesc = (s.description || "").slice(0, 80);
    const hasMore = (s.description || "").length > 80;
    listEl.innerHTML += `
      <div class="border rounded-lg px-3 py-2 mb-2 bg-white/70 flex flex-col gap-1 shadow-sm">
        <div class="flex justify-between items-center gap-2">
          <strong class="text-sm text-slate-900">${s.title || "Servicio"}</strong>
          <span class="chip chip-soft text-xs">ARS ${s.price ?? "A cotizar"}</span>
        </div>
        <p class="text-xs text-slate-600">
          ${shortDesc}${hasMore ? "..." : ""}
        </p>
        <div class="flex justify-end gap-2 mt-1">
          <button class="text-[11px] px-2 py-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50"
                  onclick="window.openServiceDetails && window.openServiceDetails('${sid}')">
            Ver detalle
          </button>
        </div>
      </div>
    `;
  });
}


// ===============================
// MAPA ESTÁTICO PERFIL PROVEEDOR
// ===============================
let providerProfileMap = null;
let providerAreaCircle = null;

function computeObfuscatedCenter(location) {
  // Desplaza levemente el centro para no mostrar el punto exacto
  // Radio máx ~300m
  const R = 6371; // km
  const maxOffsetKm = 0.3;
  const rand1 = Math.random();
  const rand2 = Math.random();
  const theta = 2 * Math.PI * rand1;
  const r = maxOffsetKm * Math.sqrt(rand2);

  const dLat = (r * Math.cos(theta)) / R;
  const dLng = (r * Math.sin(theta)) / (R * Math.cos(location.lat * Math.PI / 180));

  return {
    lat: location.lat + (dLat * 180 / Math.PI),
    lng: location.lng + (dLng * 180 / Math.PI)
  };
}

function renderProviderAreaMap(location) {
  const mapEl = document.getElementById("provider-profile-map");
  if (!mapEl || !window.google || !google.maps) return;
  if (!location || typeof location.lat !== "number" || typeof location.lng !== "number") return;

  const center = computeObfuscatedCenter(location);

  if (!providerProfileMap) {
    providerProfileMap = new google.maps.Map(mapEl, {
      center,
      zoom: 14,
      disableDefaultUI: true,
      draggable: false,
      scrollwheel: false
    });
  } else {
    providerProfileMap.setCenter(center);
    providerProfileMap.setZoom(14);
  }

  if (providerAreaCircle) {
    providerAreaCircle.setMap(null);
  }

  providerAreaCircle = new google.maps.Circle({
    strokeColor: "#2563eb",
    strokeOpacity: 0.7,
    strokeWeight: 1,
    fillColor: "#2563eb",
    fillOpacity: 0.18,
    map: providerProfileMap,
    center,
    radius: 500 // 500m de radio aproximado
  });
}


window.openUserProfile = async function (userId) {
  const nameEl = document.getElementById("provider-profile-name");
  const ratingEl = document.getElementById("provider-profile-rating");
  const neighEl = document.getElementById("provider-profile-neighborhood");
  const distEl = document.getElementById("provider-profile-distance");
  const listEl = document.getElementById("provider-reviews-list");
  const servicesListEl = document.getElementById("provider-services-list"); 
  const modalServicesListEl = document.getElementById("provider-profile-services-list"); 
  const chatBtn = document.getElementById("provider-profile-chat-btn"); 

  const uSnap = await getDoc(doc(db, "users", userId));
  if (!uSnap.exists()) return;

  const u = uSnap.data();
  const isProvider = u.isProvider === true;
  
  nameEl.innerText = u.name || u.email || "Vecino";
  neighEl.innerText = u.neighborhood ? `Barrio: ${u.neighborhood}` : "";
if (distEl && currentUserProfile?.location && u.location) {
    try {
      const d = getDistanceKm(
        currentUserProfile.location.lat,
        currentUserProfile.location.lng,
        u.location.lat,
        u.location.lng
      );
      distEl.innerText = `Distancia aproximada: ${d.toFixed(1)} km`;
    } catch (e) {
      console.log("No se pudo calcular distancia", e);
      distEl.innerText = "";
    }
  } else if (distEl) {
    distEl.innerText = "";
  }

  // Mapa estático de zona aproximada (solo proveedores con ubicación)
  const areaWrapper = document.getElementById("provider-area-wrapper");
  const mapEl = document.getElementById("provider-profile-map");

  if (areaWrapper && mapEl) {
    if (isProvider && u.location && typeof u.location.lat === "number") {
      areaWrapper.classList.remove("hidden");
      renderProviderAreaMap(u.location);
    } else {
      areaWrapper.classList.add("hidden");
    }
  }

  // Lista de servicios en el perfil propio (tab de proveedor)
  if (servicesListEl) {
    if (isProvider) {
      servicesListEl.classList.remove("hidden");
      await renderUserServices(userId, servicesListEl);
    } else {
      servicesListEl.classList.add("hidden");
      servicesListEl.innerHTML = "";
    }
  }

  // Lista de servicios dentro del modal de perfil público
  if (typeof modalServicesListEl !== "undefined" && modalServicesListEl) {
    if (isProvider) {
      modalServicesListEl.classList.remove("hidden");
      await renderUserServices(userId, modalServicesListEl);
    } else {
      modalServicesListEl.classList.add("hidden");
      modalServicesListEl.innerHTML = "";
    }
  }
  
if (chatBtn) {
  if (auth.currentUser && auth.currentUser.uid !== userId && isProvider) {
    chatBtn.classList.remove("hidden");
    chatBtn.onclick = () => {
      const servicesSection =
        document.getElementById("provider-profile-services-list") ||
        document.getElementById("provider-services-list");

      if (servicesSection) {
        try {
          servicesSection.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (e) {
          const rect = servicesSection.getBoundingClientRect();
          window.scrollTo(0, window.scrollY + rect.top - 80);
        }
        if (window.showToast) {
          window.showToast("Elegí un servicio de la lista para solicitar presupuesto.", "info");
        }
      } else {
        if (window.showToast) {
          window.showToast("Este proveedor todavía no tiene servicios publicados.", "info");
        }
      }
    };
  } else {
    chatBtn.classList.add("hidden");
  }
}

  
  if (listEl) {
    listEl.innerHTML = isProvider ? "" : `<p class="text-sm text-slate-500">Este usuario no es proveedor.</p>`;
  }

  let total = 0;
  let count = 0;

  if (isProvider) {
      const q = query(
        collection(db, "reviews"),
        where("providerId", "==", userId),
        orderBy("createdAt", "desc")
      );
      const snap = await getDocs(q);
      
      if (snap.empty) {
        listEl.innerHTML =
          `<p class="text-sm text-slate-500">Aún no tiene reseñas.</p>`;
      } else {
        listEl.innerHTML = ""; 
        snap.forEach((rev) => {
          const r = rev.data();
          total += r.score || 0;
          count += 1;
          listEl.innerHTML += `
            <div class="border-b py-2 text-sm">
              <div class="flex justify-between items-center">
                <span>${"⭐".repeat(r.score || 0)}</span>
                <span class="text-[10px] text-slate-400">${formatDate(r.createdAt)}</span>
              </div>
              <p class="mt-1">${r.comment || ""}</p>
            </div>
          `;
        });
      }
  }

  if (count > 0) {
    const avg = (total / count).toFixed(1);
    ratingEl.innerText = `${avg} ⭐ (${count} reseñas)`;
  } else {
    ratingEl.innerText = isProvider ? "Sin reseñas aún" : "N/A";
  }

  document.getElementById("provider-profile-modal")?.classList.remove("hidden");
};
window.openProviderProfile = window.openUserProfile;


window.openReviewFor = function (requestId, providerId, serviceId) {
  currentReviewTarget = { requestId, providerId, serviceId };
  document.getElementById("review-modal")?.classList.remove("hidden");
};

window.closeReviewModal = function () {
  document.getElementById("review-modal")?.classList.add("hidden");
};

window.submitReview = async function () {

  const user = auth.currentUser;
  if (!user) return window.showToast("Iniciá sesión para calificar");
  if (!currentReviewTarget) return window.showToast("No hay trabajo asociado");

  const { requestId, providerId, serviceId } = currentReviewTarget || {};

  // 🚫 Bloqueo de auto-reseñas
  if (!providerId || providerId === user.uid) {
    return window.showToast("No podés dejarte reseñas a vos mismo.", "error");
  }

  // Verificar que exista un trabajo real y completado entre ambos
  try {
    const reqRef = doc(db, "requests", requestId);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) {
      return window.showToast("No se encontró el trabajo asociado a esta reseña.", "error");
    }
    const r = reqSnap.data();
    if (r.clientId !== user.uid || r.providerId !== providerId) {
      return window.showToast("Solo podés reseñar trabajos en los que participaste como cliente.", "error");
    }
    if (r.status !== "Completado") {
      return window.showToast("Solo podés dejar reseña cuando el trabajo está marcado como Completado.", "info");
    }
  } catch(e) {
    console.error("Error validando trabajo para reseña:", e);
    return window.showToast("No se pudo validar el trabajo asociado.", "error");
  }

  const scoreValue = document.getElementById("review-score-input").value;
  const score = Number(scoreValue);
  const comment = document.getElementById("review-comment").value.trim();

  if (!score || score < 1 || score > 5) {
    return window.showToast("La puntuación debe estar entre 1 y 5");
  }

  const actorName = getCurrentUserDisplayName();

  await addDoc(collection(db, "reviews"), {
    providerId: providerId,
    clientId: user.uid,
    clientName: actorName,
    requestId: requestId,
    serviceId: serviceId,
    score,
    comment,
    createdAt: serverTimestamp()
  });

  if (providerId && providerId !== user.uid) {
    await addDoc(collection(db, "notifications"), {
      userId: providerId,
      type: "new_review",
      fromUserId: user.uid,
      message: actorName + " dejó una reseña (" + score + "/5)",
      createdAt: serverTimestamp(),
      seen: false
    });
  }

  document.getElementById("review-score-input").value = "";
  document.getElementById("review-comment").value = "";
  document.getElementById("review-modal")?.classList.add("hidden");
  showToast("Reseña enviada");
  window.loadRequests('client'); 
};



/******************************************************
 * 14) NOTIFICACIONES EN VIVO (FIRESTORE)
 ******************************************************/

function tipoATitulo(type) {
  const map = {
    post_like: "Nuevo like en tu publicación",
    post_comment: "Nuevo comentario en tu publicación",
    post_contact: "Nuevo contacto desde tu publicación",
    contact_requested: "Nueva solicitud de contacto",
    contact_accepted: "Solicitud de contacto aceptada",
    work_finished: "Un trabajo se marcó como terminado",
    chat_message: "Nuevo mensaje de chat",
    new_review: "Nueva reseña recibida",
    service_request: "Nueva solicitud de servicio",
    request_status: "Actualización de una solicitud",
    profile_updated: "Perfil actualizado",
    panic_alert: "Alerta vecinal",
    lost_found: "Nuevo objeto perdido/encontrado",
    neighborhood_event: "Nuevo evento en el barrio"
  };
  return map[type] || "Actividad en Vecinos Unidos";
}

const NOTIFICATION_ICONS = {
  post_like: "fa-solid fa-heart text-red-500",
  post_comment: "fa-solid fa-comment text-indigo-500",
  post_contact: "fa-solid fa-paper-plane text-blue-500",
  contact_requested: "fa-solid fa-user-plus text-blue-600",
  contact_accepted: "fa-solid fa-user-check text-green-500",
  work_finished: "fa-solid fa-clipboard-check text-emerald-600",
  chat_message: "fa-solid fa-message text-blue-600",
  new_review: "fa-solid fa-star text-yellow-500",
  service_request: "fa-solid fa-briefcase text-emerald-600",
  request_status: "fa-solid fa-circle-check text-green-600",
  profile_updated: "fa-solid fa-user text-gray-600",
  panic_alert: "fa-solid fa-triangle-exclamation text-red-600",
  lost_found: "fa-solid fa-box-open text-amber-600",
  neighborhood_event: "fa-solid fa-calendar-days text-purple-600",
  default: "fa-solid fa-bell text-gray-400"
};

/**
 * Crea el DOM de una notificación en la lista
 */
window.createNotificationItem = function (notification, docId) {
  const wrapper = document.createElement("div");

  const isSeenClass = notification.seen
    ? "bg-white"
    : "bg-blue-50 border-blue-400 border-l-4";

  wrapper.className =
    `card p-3 mb-2 flex items-center justify-between cursor-pointer hover:shadow-md transition ${isSeenClass}`;
  wrapper.dataset.docId = docId;

  const iconClass =
    NOTIFICATION_ICONS[notification.type] || NOTIFICATION_ICONS.default;

  let timeString = "Recién";
  if (notification.createdAt?.toDate) {
    try {
      timeString = notification.createdAt
        .toDate()
        .toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      console.log("Error formateando fecha de notificación", e);
    }
  }

  wrapper.innerHTML = `
    <div class="flex items-start gap-3">
      <i class="${iconClass} text-xl pt-1"></i>
      <div>
        <p class="text-sm font-semibold">${tipoATitulo(notification.type)}</p>
        <p class="text-xs text-gray-700">${notification.message || ""}</p>
      </div>
    </div>
    <span class="text-[10px] text-gray-400 whitespace-nowrap">${timeString}</span>
  `;

  // Click: marca como leída + navega
  wrapper.onclick = () => window.handleNotificationClick(notification, docId);

  return wrapper;
};

/**
 * Al hacer click en una notificación:
 * - se marca como vista (seen = true)
 * - se redirige a la sección correspondiente
 */
window.handleNotificationClick = async function (n, docId) {
  try {
    if (!n.seen && docId) {
      await updateDoc(doc(db, "notifications", docId), { seen: true });
      if (typeof window.listenNotificationBadge === "function") {
        window.listenNotificationBadge();
      }
    }
  } catch (e) {
    console.error("Error marcando notificación como leída:", e);
  }

  // Navegación según tipo de notificación
  switch (n.type) {
    case "chat_message":
      if (n.fromUserId && typeof window.openChatWithNeighbor === "function") {
        window.openChatWithNeighbor(n.fromUserId, n.fromUserName || "Vecino");
      }
      if (typeof window.showView === "function") showView("chat-view");
      break;

    case "post_contact":
    case "contact_requested":
      // Solicitudes de contacto → pestaña CONTACTOS de Trabajos
      if (typeof window.showView === "function") showView("requests-view");
      if (typeof window.switchRequestsTab === "function") {
        window.switchRequestsTab("contacts");
      }
      break;

    case "contact_accepted":
      // Contacto aceptado → puede ir a chats o a contactos, elegimos chat
      if (typeof window.showView === "function") showView("chat-view");
      break;

    case "work_finished":
    case "service_request":
    case "request_status":
      if (typeof window.showView === "function") showView("requests-view");
      break;

    case "post_like":
    case "post_comment":
      if (typeof window.showView === "function") showView("news-feed-view");
      break;

    case "new_review":
    case "profile_updated":
      if (typeof window.showView === "function") showView("profile-view");
      break;

    case "panic_alert":
    case "lost_found":
    case "neighborhood_event":
      // Por ahora, los mandamos al muro
      if (typeof window.showView === "function") showView("news-feed-view");
      break;

    default:
      // Fallback: ir al centro de notificaciones
      if (typeof window.showView === "function") showView("notifications-view");
      break;
  }
};

/**
 * Suscripción en tiempo real a la colección "notifications"
 * - Llena la lista
 * - Muestra toast en nuevas
 * - Mantiene el badge sincronizado
 */
window.subscribeNotifications = function () {
  const user = auth.currentUser;
  if (!user) return;

  const notificationsList = document.getElementById("notifications-list");
  if (!notificationsList) return;

  if (typeof notificationsUnsub === "function") {
    notificationsUnsub();
  }

  const qNotif = query(
    collection(db, "notifications"),
    where("userId", "==", user.uid),
    orderBy("createdAt", "desc")
  );

  notificationsUnsub = onSnapshot(
    qNotif,
    (snap) => {
      notificationsList.innerHTML = "";

      // Toast para NUEVAS notificaciones agregadas
      snap.docChanges().forEach((change) => {
        if (change.type === "added") {
          const n = change.doc.data();
          if (!n.seen && typeof window.showToast === "function") {
            window.showToast(n.message || "Nueva actividad en Vecinos Unidos");
          }
        }
      });

      if (snap.empty) {
        notificationsList.innerHTML =
          `<p class="text-center text-gray-500 py-4">No tenés notificaciones por ahora.</p>`;
      } else {
        snap.docs.forEach((docSnap) => {
          const n = docSnap.data();
          const item = window.createNotificationItem(n, docSnap.id);
          notificationsList.appendChild(item);
        });
      }

      // Mantener el badge sincronizado
      if (typeof window.listenNotificationBadge === "function") {
        window.listenNotificationBadge();
      }
    },
    (error) => {
      console.error("Error en suscripción de notificaciones:", error);
      notificationsList.innerHTML =
        `<p class="text-center text-red-500 py-4">Error al cargar las notificaciones.</p>`;
    }
  );
};

/**
 * Botón "Marcar todo leído"
 */
window.markAllNotificationsSeen = async function () {
  const user = auth.currentUser;
  if (!user) return;

  const qUnseen = query(
    collection(db, "notifications"),
    where("userId", "==", user.uid),
    where("seen", "==", false)
  );

  const snap = await getDocs(qUnseen);
  if (snap.empty) {
    if (typeof window.showToast === "function") {
      window.showToast("No tenés notificaciones pendientes");
    }
    return;
  }

  const ops = snap.docs.map((d) => updateDoc(d.ref, { seen: true }));
  await Promise.all(ops);

  if (typeof window.showToast === "function") {
    window.showToast("Notificaciones marcadas como leídas");
  }

  if (typeof window.listenNotificationBadge === "function") {
    window.listenNotificationBadge();
  }
};

/******************************************************
 * 15) DOM EVENTS / INIT MAPS  (CORREGIDO COMPLETO)
 ******************************************************/
document.addEventListener("DOMContentLoaded", () => {

  /*********************************************
   *  LOGIN
   *********************************************/
  const loginBtn = document.getElementById("login-btn");
  if (loginBtn) {
    loginBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.login();
    });
  }

  /*********************************************
   *  REGISTRO
   *********************************************/
  const registerBtn = document.getElementById("register-btn");
  if (registerBtn) {
    registerBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.register();
    });
  }

  /*********************************************
   *  PUBLICAR POST
   *********************************************/
  const publishPostBtn = document.getElementById("publish-post-btn");
  if (publishPostBtn) {
    publishPostBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.publishPost();
    });
  }

  /*********************************************
   *  ENVIAR MENSAJE DEL CHAT
   *********************************************/
  const chatSendBtn = document.getElementById("chat-send-btn");
  if (chatSendBtn) {
    chatSendBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.sendChatMessage();
    });
  }

  /*********************************************
   *  BUSCAR SERVICIOS (LISTA)
   *********************************************/
  const searchBtn = document.getElementById("search-btn");
  if (searchBtn) {
    searchBtn.addEventListener("click", (e) => {
      e.preventDefault();
      if (typeof applyServiceSearch === "function") {
        applyServiceSearch();
      } else {
        console.warn("⚠ applyServiceSearch no existe aún");
      }
    });
  }

  /*********************************************
   *  FILTRO DEL MAPA (CORRECTO)
   *********************************************/
  const mapFilter = document.getElementById("map-category-filter");
  if (mapFilter) {
    mapFilter.addEventListener("change", (e) => {
      const category = e.target.value;
      if (typeof window.filterMapByCategory === "function") {
        window.filterMapByCategory(category);
      } else {
        console.warn("⚠ filterMapByCategory no está definido");
      }
    });
  }

  /*********************************************
   *  BUSCAR VECINOS CERCANOS
   *********************************************/
  const neighborSearchBtn = document.getElementById("neighbor-search-btn");
  if (neighborSearchBtn) {
    neighborSearchBtn.addEventListener("click", (e) => {
      e.preventDefault();
      if (typeof window.searchNeighbors === "function") {
        window.searchNeighbors();
      }
    });
  }

  /*********************************************
   *  OBJETOS PERDIDOS / ENCONTRADOS
   *********************************************/
  const lostFoundBtn = document.getElementById("publish-lost-found-btn");
  if (lostFoundBtn) {
    lostFoundBtn.addEventListener("click", (e) => {
      e.preventDefault();
      if (typeof window.publishLostFound === "function") {
        window.publishLostFound();
      }
    });
  }
/******************************************************
 * ⭐ MOSTRAR OBJETOS PERDIDOS / ENCONTRADOS (LOST & FOUND)
 * Versión final, unificada, sin duplicados y sin errores.
 ******************************************************/

//  VARIABLES GLOBALES (Scope Correcto)
window.currentLostFoundType = "list";

window.lostFoundModal = document.getElementById("lost-found-modal");
window.lfTitleInput = document.getElementById("lf-title");
window.lfDescriptionInput = document.getElementById("lf-description");
window.lfDateInput = document.getElementById("lf-date");
window.lfCategoryInput = document.getElementById("lf-category");
window.lfFileInput = document.getElementById("lf-file-input");
window.lfGeoEnabled = document.getElementById("lf-geo-enabled");

//  Elementos del Muro
window.postsList = document.getElementById("posts-list");
window.lostfoundList = document.getElementById("lostfound-list");
window.lostfoundTitle = document.getElementById("lostfound-title");
window.lostfoundContent = document.getElementById("lostfound-content");


/******************************************************
 /******************************************************
 * ⭐ MOSTRAR LISTA LOST & FOUND (VERSIÓN FINAL)
 ******************************************************/
window.showLostFound = function (mode = "list") {

    //  ACTIVAR LA VISTA DONDE EXISTE EL LOST & FOUND
    // (Funciona incluso si showView NO es global)
    const feedView = document.getElementById("news-feed-view");
    if (feedView) {
        feedView.style.display = "block";
        feedView.classList.remove("hidden");
    }

    //  Verificación de elementos críticos
    if (!window.lostfoundList || !window.postsList || !window.lostfoundContent || !window.lostfoundTitle) {
        console.error("❌ Elementos Lost & Found no encontrados");
        return;
    }

    //  Volver al muro
    if (mode === "wall") {
        window.lostfoundList.classList.add("hidden");
        window.postsList.classList.remove("hidden");
        return;
    }

    //  Mostrar lista y ocultar el muro
    window.postsList.classList.add("hidden");
    window.lostfoundList.classList.remove("hidden");

    // Loader inicial
    window.lostfoundContent.innerHTML = `
        <div class="p-10 text-center text-gray-400">
            <i class="fa-solid fa-spinner fa-spin text-3xl mb-3 text-[#2563eb]"></i>
            <p>Cargando lista de objetos...</p>
        </div>
    `;

    // Determinar filtro
    let filterType = "Perdido";
    let titleText = "Objetos Perdidos";

    if (mode === "found") {
        filterType = "Encontrado";
        titleText = "Objetos Encontrados";
    }

    window.lostfoundTitle.innerText = titleText;

    //  Consulta Firestore
    const q = query(
        collection(db, "lost_found"),
        where("type", "==", filterType),
        orderBy("createdAt", "desc")
    );

    onSnapshot(q, (snap) => {
        window.lostfoundContent.innerHTML = "";

        if (snap.empty) {
            window.lostfoundContent.innerHTML = `
                <div class="p-10 text-center text-gray-400">
                    <i class="fa-solid fa-box-archive text-4xl mb-2 opacity-30"></i>
                    <p>No hay objetos ${filterType === "Perdido" ? "perdidos" : "encontrados"} publicados.</p>
                </div>
            `;
            return;
        }

        snap.forEach((docSnap) => {
            const d = docSnap.data();
            const id = docSnap.id;

            const isOwner = auth.currentUser && auth.currentUser.uid === d.userId;
            const isResolved = d.status === "Resuelto";

            window.lostfoundContent.innerHTML += `
                <div class="card p-4 shadow-sm border border-gray-200">

                    <span class="chip ${d.type === 'Perdido' ? 'bg-yellow-100 text-yellow-800' : 'bg-emerald-100 text-emerald-800'} font-bold">
                        ${d.type}
                    </span>

                    ${isResolved ? '<span class="text-green-700 font-bold text-xs ml-2">✔ Resuelto</span>' : ''}

                    <img src="${d.imageUrl || 'https://placehold.co/300'}"
                         class="w-full h-40 object-cover rounded mt-3" />

                    <h4 class="font-bold mt-3">${d.title}</h4>
                    <p class="text-xs text-gray-600">${d.description}</p>

                    <p class="text-xs text-gray-500 mt-2">
                        <i class="fa-solid fa-location-dot"></i>
                        ${d.neighborhood || "Barrio desconocido"}
                    </p>

                    <div class="mt-3">
                        ${
                            isOwner && !isResolved
                                ? `<button class="btn w-full bg-green-600 text-xs mt-1"
                                           onclick="window.resolveLostFound('${id}')">
                                        Marcar como resuelto
                                   </button>`
                                : (!isOwner && !isResolved
                                    ? `<button class="btn w-full bg-blue-600 text-xs mt-1"
                                                onclick="window.contactLostFound('${d.userId}', '${d.title}')">
                                            Contactar
                                          </button>`
                                    : "")
                        }
                    </div>
                </div>
            `;
        });
    });
};
/******************************************************
 * ⭐ ABRIR MODAL PARA PUBLICAR OBJETO
 ******************************************************/
window.showLostFoundModal = function (type) {

    if (!auth.currentUser) {
        window.showToast("Debes iniciar sesión para publicar.", "error");
        return;
    }

    window.currentLostFoundType = type;

    window.lfTitleInput.value = "";
    window.lfDescriptionInput.value = "";
    window.lfDateInput.value = new Date().toISOString().slice(0, 10);
    window.lfFileInput.value = "";
    window.lfGeoEnabled.checked = false;

    if (type === "lost") {
        document.getElementById("lost-found-modal-title").textContent = "Reportar Objeto Perdido";
        document.getElementById("lost-found-modal-subtitle").textContent = "¡Ayudemos a encontrar lo que perdiste!";
        const btn = document.getElementById("publish-lost-found-btn");
        btn.textContent = "Publicar Objeto Perdido";
        btn.classList.remove("bg-emerald-500");
        btn.classList.add("bg-[#2563eb]");
    } else {
        document.getElementById("lost-found-modal-title").textContent = "Reportar Objeto Encontrado";
        document.getElementById("lost-found-modal-subtitle").textContent = "¡Gracias por ayudar a un vecino!";
        const btn = document.getElementById("publish-lost-found-btn");
        btn.textContent = "Publicar Objeto Encontrado";
        btn.classList.remove("bg-[#2563eb]");
        btn.classList.add("bg-emerald-500");
    }

    window.lostFoundModal.classList.remove("hidden");
};


/******************************************************
 * ⭐ PUBLICAR OBJETO EN FIRESTORE
 ******************************************************/
window.publishLostFound = async function () {

    const title = window.lfTitleInput.value.trim();
    const description = window.lfDescriptionInput.value.trim();
    const date = window.lfDateInput.value;
    const category = window.lfCategoryInput.value;
    const hasImage = window.lfFileInput.files.length > 0;

    if (!title || !description || !date) {
        window.showToast("Por favor, completa el título, descripción y fecha.", "error");
        return;
    }

    window.lostFoundModal.classList.add("hidden");

    window.showToast(
        `Publicando objeto ${window.currentLostFoundType === "lost" ? "Perdido" : "Encontrado"}...`,
        "info"
    );

    let imageUrl = "";

    if (hasImage) {
        console.log(" Subiendo imagen…");
        // imageUrl = await uploadFile(window.lfFileInput.files[0], "lostfound");
    }

    /*
    await addDoc(collection(db, "lost_found"), {
        type: window.currentLostFoundType,
        title,
        description,
        date,
        category,
        imageUrl,
        userId: auth.currentUser.uid,
        createdAt: serverTimestamp()
    });
    */

    window.showToast(`¡Objeto "${title}" publicado con éxito!`, "success");

    window.showLostFound("list");
};


//  Al cargar: mostrar el muro
window.addEventListener("load", () => {
    if (window.postsList && window.lostfoundList) {
        window.postsList.classList.remove("hidden");
        window.lostfoundList.classList.add("hidden");
    }
});

const mapsInterval = setInterval(() => {
  if (window.google && google.maps && google.maps.places) {
    try {
      if (typeof initProfileAutocomplete === "function") {
        initProfileAutocomplete();
      }
      if (typeof initProvidersMap === "function") {
        initProvidersMap(); //  Esto debe ejecutarse una vez
      }
    } catch (err) {
      console.error("❌ Error inicializando Google Maps:", err);
    }
    clearInterval(mapsInterval);
  }
}, 500);
/******************************************************
 * 7) GESTIÓN DE TRABAJOS (PEDIDOS)
 ******************************************************/

/**
 * Carga y muestra los pedidos de trabajo creados por el usuario actual.
 * ESTA ES LA FUNCIÓN CLAVE PARA "MIS PEDIDOS".
 */
window.loadMyRequests = async function () {
    const listContainer = document.getElementById('myRequestsList');
    if (!listContainer) {
        console.error("❌ Contenedor 'myRequestsList' no encontrado.");
        return;
    }

    // Mostrar un spinner o mensaje de carga
    listContainer.innerHTML = `<div class="text-center p-4 text-gray-500">Cargando tus pedidos...</div>`;

    if (!window.currentUser) {
        listContainer.innerHTML = `<div class="text-center p-4 text-red-500">Debes iniciar sesión para ver tus pedidos.</div>`;
        return;
    }

    const userId = window.currentUser.uid;

    try {
        // ⭐ LA CONSULTA CLAVE: Filtrar por el ID del usuario actual como solicitante (requesterId)
        const requestsQuery = query(
            collection(db, "requests"), // Asumiendo que la colección es "requests"
            where("requesterId", "==", userId),
            orderBy("createdAt", "desc") // Ordenar por fecha de creación
        );

        const snapshot = await getDocs(requestsQuery);
        const requests = [];

        snapshot.forEach(doc => {
            requests.push({ id: doc.id, ...doc.data() });
        });

        if (requests.length === 0) {
            listContainer.innerHTML = `<div class="text-center p-4 text-gray-500">Aún no has creado ningún pedido de trabajo.</div>`;
        } else {
            // Renderiza la lista de pedidos
            listContainer.innerHTML = window.renderRequestsList(requests);
            window.showToast(`Se cargaron ${requests.length} pedidos.`, "success");
        }
    } catch (error) {
        console.error("❌ Error al cargar mis pedidos:", error);
        listContainer.innerHTML = `<div class="text-center p-4 text-red-500">Error al cargar los datos: ${error.message}</div>`;
        window.showToast("Error al cargar tus pedidos.", "error");
    }
};

/**
 * Genera el HTML para la lista de pedidos de trabajo.
 * @param {Array<Object>} requests - Array de objetos de pedido.
 * @returns {string} HTML renderizado.
 */
window.renderRequestsList = function (requests) {
    return requests.map(req => {
        // Formatear la fecha
        const date = req.createdAt ? new Date(req.createdAt.toDate()).toLocaleDateString() : 'Fecha desconocida';
        
        // Determinar el estilo del estado
        let statusClass = 'bg-gray-200 text-gray-800';
        if (req.status === 'open' || req.status === 'pendiente') {
            statusClass = 'bg-blue-100 text-blue-800';
        } else if (req.status === 'accepted' || req.status === 'aceptado') {
            statusClass = 'bg-green-100 text-green-800';
        } else if (req.status === 'completed' || req.status === 'finalizado') {
            statusClass = 'bg-purple-100 text-purple-800';
        } else if (req.status === 'rejected' || req.status === 'rechazado') {
            statusClass = 'bg-red-100 text-red-800';
        }

        return `
            <div class="bg-white p-4 mb-3 rounded-lg shadow-sm border border-gray-100">
                <div class="flex justify-between items-start">
                    <h3 class="text-lg font-bold text-gray-800">${req.title || 'Sin título'}</h3>
                    <span class="px-2 py-0.5 text-xs font-semibold rounded-full ${statusClass}">
                        ${req.status ? req.status.toUpperCase() : 'N/A'}
                    </span>
                </div>
                <p class="text-sm text-gray-600 mt-1">${req.description ? req.description.substring(0, 100) + (req.description.length > 100 ? '...' : '') : 'Sin descripción'}</p>
                <div class="text-xs text-gray-400 mt-2">
                    <span>Categoría: ${req.category || 'Otros'}</span> |
                    <span>Fecha: ${date}</span>
                </div>
                <button 
                    class="mt-3 text-sm font-semibold text-blue-600 hover:text-blue-800"
                    onclick="window.showRequestDetail('${req.id}')"
                >
                    Ver Detalles
                </button>
            </div>
        `;
    }).join('');
};

/**
 * Placeholder para ver el detalle de un pedido (debes implementarla)
 */
window.showRequestDetail = function (requestId) {
    console.log(`Navegando al detalle del pedido ID: ${requestId}`);
    // Aquí puedes llamar a showView('requestDetailView') y cargar los datos
    window.showToast(`Detalles del pedido ${requestId} (no implementado aún)`, "info");
};

/****************************************************** * 
⭐ 3) BARRIO ACTUAL EN EL MURO
 ******************************************************/
 window.updateWallHeader = function () {
    let zone = window.currentUserProfile?.neighborhood;
    //  Corrección definitiva:
    // Si viene null, undefined, vacío o “N/A”, entonces SÍ mostramos “Sin barrio”.
    if (!zone || zone === "N/A") {
        zone = "Sin barrio";
    }
    //  Si tiene un barrio válido, usarlo SIEMPRE.
    const filter = window.postFilter === "mine" ? (zone === "Sin barrio" ? "Mi barrio desde perfil" : `Mi barrio (${zone})`) : "Todos";
    const div = document.getElementById("wall-location-indicator");
    if (!div) return;
    
    //  CORRECCIÓN AQUÍ: Usar acentos graves (` `) para la template string
    div.innerHTML = `<div class="px-4 py-2 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold inline-flex items-center gap-2 shadow-sm">
        <i class="fa-solid fa-location-dot"></i> Viendo publicaciones de: <b>${filter}</b>
    </div>`;
};

console.log("Lost & Found cargado correctamente en Vecinos Unidos.");
});


/******************************************************
 * CONTACTO CON COOLDOWN 24H
 ******************************************************/
window.contactFromPost = async function(postId, ownerId, btnEl){
  try {
    const user = auth.currentUser;
    if (!user) { 
      showToast("Debés iniciar sesión","error"); 
      return; 
    }

    // 🚫 Bloqueo de auto-contacto
    if (user.uid === ownerId) {
      showToast("No podés contactarte con vos mismo.","info");
      if (btnEl) {
        try {
          btnEl.innerText = "Es tu publicación";
          btnEl.disabled = true;
          btnEl.classList.add("opacity-50");
        } catch(e){}
      }
      return;
    }

    // Cooldown 24hs: revisar último contacto
    const q = query(
      collection(db,"contactRequests"),
      where("requesterId","==", user.uid),
      where("targetId","==", ownerId),
      orderBy("createdAt","desc"),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const last = snap.docs[0].data();
      if (last.createdAt && last.createdAt.toMillis() > Date.now() - 86400000) {
        if (btnEl) {
          btnEl.innerText = "Ya contactado";
          btnEl.disabled = true;
          btnEl.classList.add("opacity-50");
        }
        showToast("Ya contactaste hace menos de 24 horas","warning");
        return;
      }
    }

    await addDoc(collection(db,"contactRequests"),{
      requesterId: user.uid,
      targetId: ownerId,
      postId,
      status: "pendiente",
      createdAt: serverTimestamp()
    });
    if (btnEl) {
      btnEl.innerText = "Solicitud enviada";
      btnEl.disabled = true;
      btnEl.classList.add("opacity-50");
    }
    showToast("Solicitud enviada","success");

  } catch(e){
    console.error("contactFromPost error", e);
    showToast("Error al contactar","error");
  }
};

/******************************************************
 * PANEL PROFESIONAL DE TRABAJOS
 ******************************************************/
window.loadMyJobs = async function(){
  try {
    const user = auth.currentUser;
    if(!user) return;

    const q = query(
      collection(db,"contactRequests"),
      where("requesterId","==", user.uid)
    );
    const q2 = query(
      collection(db,"contactRequests"),
      where("targetId","==", user.uid)
    );
    const [snapSent, snapRecv] = await Promise.all([getDocs(q), getDocs(q2)]);

    window.jobsPanelData = {
      enviados: snapSent.docs.map(d=>({id:d.id,...d.data()})),
      recibidos: snapRecv.docs.map(d=>({id:d.id,...d.data()}))
    };

    console.log("Panel trabajos", window.jobsPanelData);
    // UI rendering left to HTML integration
  } catch(e){
    console.error("loadMyJobs error", e);
  }
};



/******************************************************
 * ABRIR CHAT DESDE GESTIÓN DE TRABAJOS
 ******************************************************/
window.openChatFromRequest = async function (requestId) {
  try {
    const ref = doc(db, "requests", requestId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const r = snap.data();
    if (!r.chatId) {
      showToast("El chat aún no está habilitado. El proveedor debe aceptar primero.", "warning");
      return;
    }

    if (typeof window.openChat === "function") {
      window.openChat(r.chatId);
    }
  } catch (e) {
    console.error("openChatFromRequest error", e);
    showToast("Error abriendo el chat", "error");
  }
};




window.sendDetailedServiceRequest = async function () {
  const user = auth.currentUser;
  if (!user) {
    alert("Tenés que iniciar sesión para enviar una solicitud.");
    return;
  }
  if (!window.currentServiceDetailId) {
    alert("No se encontró el servicio seleccionado.");
    return;
  }
  const textarea = document.getElementById("request-description-text");
  const desc = textarea ? textarea.value.trim() : "";

  try {
    await addDoc(collection(db, "requests"), {
      serviceId: window.currentServiceDetailId,
      providerId: window.currentServiceProviderId || null,
      clientId: user.uid,
      message: desc || "",
      status: "Pendiente",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (textarea) textarea.value = "";
    const modal = document.getElementById("request-description-modal");
    if (modal) modal.classList.add("hidden");
    window.showToast && window.showToast("Solicitud enviada al proveedor", "success");
    if (typeof loadRequests === "function") {
      loadRequests("client");
    }
  } catch (e) {
    console.error("sendDetailedServiceRequest error", e);
    alert("No se pudo enviar la solicitud. Intentá nuevamente.");
  }
};

/******************************************************
 * CONTACTO UNIFICADO 2025 — Versión final
 * - Bloquea auto-contacto
 * - Respeta cooldown de 24h
 * - Crea contactRequest limpio
 * - Genera notificación rica con título de post
 ******************************************************/
window.contactFromPost = async function (postId, ownerId, btnEl) {
  try {
    const user = auth.currentUser;
    if (!user) {
      window.showToast("Debés iniciar sesión para contactar vecinos.", "info");
      return;
    }

    // 🚫 Bloqueo de auto-contacto
    if (user.uid === ownerId) {
      window.showToast("No podés contactarte con vos mismo.", "info");
      if (btnEl) {
        btnEl.innerText = "Es tu publicación";
        btnEl.classList.add("cursor-not-allowed", "opacity-60");
        btnEl.disabled = true;
      }
      return;
    }

    // ⏱️ Cooldown 24h
    const q = query(
      collection(db, "contactRequests"),
      where("requesterId", "==", user.uid),
      where("targetId", "==", ownerId),
      orderBy("createdAt", "desc")
    );
    const snapLast = await getDocs(q);
    if (!snapLast.empty) {
      const last = snapLast.docs[0].data();
      if (last.createdAt && last.createdAt.toDate) {
        const diffMs = Date.now() - last.createdAt.toDate().getTime();
        const diffHours = diffMs / (1000 * 60 * 60);
        if (diffHours < 24) {
          window.showToast("Ya enviaste una solicitud a este vecino en las últimas 24 horas.", "info");
          if (btnEl) {
            btnEl.innerText = "Solicitud enviada";
            btnEl.classList.add("cursor-not-allowed", "opacity-60");
            btnEl.disabled = true;
          }
          return;
        }
      }
    }

    // Intento leer el post
    let postText = "";
    try {
      const postSnap = await getDoc(doc(db, "posts", postId));
      if (postSnap.exists()) {
        const postData = postSnap.data();
        postText = postData.text || postData.title || "";
      }
    } catch (e) {
      console.warn("No se pudo leer el post para contactFromPost", e);
    }

    const requesterName = getCurrentUserDisplayName();
    const requesterIsProvider = !!(window.currentUserProfile && currentUserProfile.isProvider);

    // 🗂️ Crear contactRequest principal
    await addDoc(collection(db, "contactRequests"), {
      requesterId: user.uid,
      requesterName,
      requesterIsProvider,
      targetId: ownerId,
      postId,
      postText: postText || "",
      status: "Pendiente",
      createdAt: serverTimestamp()
    });

    // 🔔 Notificación rica
    const safeTitle = postText && postText.trim().length
      ? postText.trim().slice(0, 80)
      : "Publicación sin título";

    await addDoc(collection(db, "notifications"), {
      userId: ownerId,
      type: "contact_requested",
      fromUserId: user.uid,
      fromUserName: requesterName,
      fromIsProvider: requesterIsProvider,
      postId,
      postText: postText || "",
      message: `${requesterName} quiere contactarte por el post: "${safeTitle}"`,
      createdAt: serverTimestamp(),
      seen: false
    });

    // UI
    if (btnEl) {
      btnEl.innerText = "Solicitud enviada";
      btnEl.classList.remove("text-blue-600");
      btnEl.classList.add(
        "text-gray-400",
        "opacity-60",
        "cursor-not-allowed"
      );
      btnEl.disabled = true;
    }

    window.showToast("Solicitud enviada. El vecino deberá aceptarla.");
  } catch (e) {
    console.error("Error en contactFromPost unificado:", e);
    window.showToast("Ocurrió un error al enviar la solicitud.", "error");
  }
};
