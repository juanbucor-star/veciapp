
// Vecinos Unidos - Módulo Avanzado (A–G)
// Requiere que app.js haya expuesto: window.auth, window.db, window.storage, window.firebaseApp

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
  arrayUnion,
  arrayRemove,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const auth = window.auth;
const db = window.db;

// Pequeña ayuda
function ensureUser() {
  const u = auth.currentUser;
  if (!u) throw new Error("No logueado");
  return u;
}

function niceDate(tsOrIso) {
  if (!tsOrIso) return "";
  if (tsOrIso.seconds) return new Date(tsOrIso.seconds * 1000).toLocaleString();
  return new Date(tsOrIso).toLocaleString();
}

/******************************************************
 * A) NOTIFICACIONES AVANZADAS
 ******************************************************/
window.openNotificationsCenter = function () {
  const user = auth.currentUser;
  if (!user) {
    alert("Iniciá sesión para ver tus notificaciones");
    return;
  }

  let panel = document.getElementById("vu-notifications-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "vu-notifications-panel";
    panel.className = "fixed inset-0 bg-black/40 flex justify-end z-[9998]";
    panel.innerHTML = `
      <div class="w-full sm:w-96 bg-white h-full shadow-xl flex flex-col">
        <div class="px-4 py-3 border-b flex items-center justify-between">
          <h2 class="font-semibold text-lg">Notificaciones</h2>
          <div class="flex items-center gap-2">
            <button id="vu-mark-all-read"
                    class="text-xs px-2 py-1 rounded-full bg-gray-100 hover:bg-gray-200">
              Marcar todas como leídas
            </button>
            <button id="vu-close-notifications" class="text-gray-500 hover:text-gray-800">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
        <div id="vu-notifications-list" class="flex-1 overflow-y-auto p-3 space-y-2 text-sm"></div>
      </div>
    `;
    document.body.appendChild(panel);

    panel.querySelector("#vu-close-notifications").onclick = () => {
      panel.remove();
    };

    panel.querySelector("#vu-mark-all-read").onclick = async () => {
      try {
        const qNotif = query(
          collection(db, "notifications"),
          where("userId", "==", user.uid),
          where("seen", "==", false)
        );
        const snap = await getDocs(qNotif);
        const batchPromises = [];
        snap.forEach((docSnap) => {
          batchPromises.push(
            updateDoc(doc(db, "notifications", docSnap.id), { seen: true })
          );
        });
        await Promise.all(batchPromises);
      } catch (e) {
        console.error("Error marcando como leídas", e);
        alert("No se pudieron marcar como leídas");
      }
    };
  }

  const list = panel.querySelector("#vu-notifications-list");
  list.innerHTML = `<p class="text-center text-gray-400 py-4">Cargando...</p>`;

  const qNotif = query(
    collection(db, "notifications"),
    where("userId", "==", user.uid),
    orderBy("createdAt", "desc")
  );

  onSnapshot(qNotif, (snap) => {
    if (snap.empty) {
      list.innerHTML = `<p class="text-center text-gray-400 py-6">No tenés notificaciones todavía.</p>`;
      return;
    }

    list.innerHTML = "";
    snap.forEach((docSnap) => {
      const n = docSnap.data();
      const isUnread = n.seen === false;
      const row = document.createElement("div");
      row.className =
        "border rounded-lg px-3 py-2 flex flex-col gap-0.5 cursor-pointer " +
        (isUnread ? "bg-blue-50 border-blue-200" : "bg-white border-gray-200");

      row.innerHTML = `
        <div class="flex justify-between items-center gap-2">
          <p class="text-xs font-semibold text-gray-700">
            ${mapNotificationTitle(n.type)}
          </p>
          <span class="text-[10px] text-gray-400">${niceDate(n.createdAt)}</span>
        </div>
        <p class="text-xs text-gray-700">${n.message || ""}</p>
        <div class="mt-1 flex justify-between items-center">
          <button class="text-[11px] text-blue-600 underline vu-go-btn">
            Ir a sección
          </button>
          ${
            isUnread
              ? '<span class="inline-flex items-center gap-1 text-[10px] text-blue-700"><span class="w-2 h-2 rounded-full bg-blue-600"></span>Nuevo</span>'
              : ""
          }
        </div>
      `;

      row.querySelector(".vu-go-btn").onclick = (ev) => {
        ev.stopPropagation();
        handleNotificationNavigation(n);
      };

      row.onclick = async () => {
        if (isUnread) {
          try {
            await updateDoc(doc(db, "notifications", docSnap.id), { seen: true });
          } catch (e) {
            console.error("Error marcando notificación como leída", e);
          }
        }
      };

      list.appendChild(row);
    });
  });
};

function mapNotificationTitle(type) {
  const map = {
    post_like: "Nuevo like en tu publicación",
    post_comment: "Nuevo comentario",
    chat_message: "Nuevo mensaje",
    new_review: "Nueva reseña",
    service_request: "Nueva solicitud de servicio",
    request_status: "Actualización de trabajo",
    profile_updated: "Perfil actualizado",
    post_contact: "Nuevo contacto desde publicación",
    contact_requested: "Solicitud de contacto",
  };
  return map[type] || "Notificación";
}

function handleNotificationNavigation(n) {
  try {
    if (!window.showView) return;

    if (n.type === "chat_message") {
      window.showView("chat-view");
    } else if (n.type === "post_like" || n.type === "post_comment" || n.type === "post_contact") {
      window.showView("news-feed-view");
    } else if (n.type === "service_request" || n.type === "request_status") {
      window.showView("requests-view");
    } else if (n.type === "new_review") {
      window.showView("profile-view");
    }
  } catch (e) {
    console.error("Error navegando desde notificación", e);
  }
}

// Permitir abrir el centro haciendo click en el badge (si existe)
document.addEventListener("click", (e) => {
  const target = e.target;
  if (!target) return;
  const el = target.closest("#notifications-badge");
  if (el) {
    e.preventDefault();
    window.openNotificationsCenter();
  }
});


/******************************************************
 * B) CHAT PRO (visto + escribiendo...)
 ******************************************************/
import {
  getFirestore,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Tipado simple
let typingUnsub = null;
let visibilityHandlerAttached = false;

async function setTypingState(chatId, isTyping) {
  const user = auth.currentUser;
  if (!user || !chatId) return;
  try {
    await updateDoc(doc(db, "chats", chatId), {
      [`typing.${user.uid}`]: isTyping,
    });
  } catch (e) {
    console.warn("No se pudo actualizar typing", e);
  }
}

function attachTypingUI(chatId) {
  const input = document.getElementById("chat-message-input");
  const footer = document.getElementById("chat-typing-indicator");
  if (!input || !footer) return;

  let typingTimeout = null;

  input.addEventListener("input", () => {
    setTypingState(chatId, true);
    if (typingTimeout) clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => setTypingState(chatId, false), 1500);
  });

  if (typingUnsub) typingUnsub();
  typingUnsub = onSnapshot(doc(db, "chats", chatId), (snap) => {
    const data = snap.data() || {};
    const typing = data.typing || {};
    const me = auth.currentUser?.uid;
    const someoneTyping = Object.entries(typing).some(
      ([uid, val]) => uid !== me && val === true
    );
    footer.textContent = someoneTyping ? "El vecino está escribiendo..." : "";
  });
}

async function markChatAsSeen(chatId) {
  const user = auth.currentUser;
  if (!user || !chatId) return;
  try {
    await updateDoc(doc(db, "chats", chatId), {
      [`seenBy.${user.uid}`]: serverTimestamp(),
    });
  } catch (e) {
    console.warn("No se pudo marcar chat como visto", e);
  }
}

// Monkey patch de openChat para sumar Chat Pro
if (window.openChat) {
  const originalOpenChat = window.openChat;
  window.openChat = function (chatId, otherId) {
    originalOpenChat(chatId, otherId);

    // Adjuntar UI typing & visto
    setTimeout(() => {
      attachTypingUI(chatId);
      markChatAsSeen(chatId);
    }, 400);

    if (!visibilityHandlerAttached) {
      visibilityHandlerAttached = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && window.currentChatId) {
          markChatAsSeen(window.currentChatId);
        }
      });
    }
  };
}


/******************************************************
 * C) LANDING + SEO (helper simple)
 ******************************************************/
window.injectBasicSEO = function () {
  const head = document.head;
  const metaDesc = document.createElement("meta");
  metaDesc.name = "description";
  metaDesc.content =
    "Vecinos Unidos: encontrá proveedores confiables, eventos del barrio, objetos perdidos y oportunidades cerca de tu casa.";
  head.appendChild(metaDesc);

  const metaOg = document.createElement("meta");
  metaOg.setAttribute("property", "og:title");
  metaOg.content = "Vecinos Unidos — Tu barrio conectado";
  head.appendChild(metaOg);
};


/******************************************************
 * D) MARKETPLACE ENTRE VECINOS
 ******************************************************/
window.createMarketItem = async function (payload) {
  const user = ensureUser();
  const data = {
    ...payload,
    userId: user.uid,
    userName: window.currentUserProfile?.name || user.email || "Vecino",
    status: "Disponible",
    createdAt: serverTimestamp(),
  };
  await addDoc(collection(db, "market_items"), data);
};

window.loadMarketItems = function () {
  const list = document.getElementById("market-list");
  if (!list) return;

  const qItems = query(
    collection(db, "market_items"),
    orderBy("createdAt", "desc")
  );

  onSnapshot(qItems, (snap) => {
    list.innerHTML = "";
    if (snap.empty) {
      list.innerHTML =
        '<p class="text-center text-gray-500 col-span-full">No hay publicaciones de compra/venta.</p>';
      return;
    }
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const el = document.createElement("div");
      el.className = "card flex flex-col gap-1";
      el.innerHTML = `
        <div class="flex justify-between items-center gap-2">
          <h3 class="font-semibold text-sm">${d.title || "Publicación"}</h3>
          <span class="chip chip-soft text-xs">${d.status || "Disponible"}</span>
        </div>
        <p class="text-xs text-gray-600">${d.description || ""}</p>
        <p class="text-xs text-gray-500">Barrio: ${d.neighborhood || "N/A"}</p>
        <p class="text-sm font-bold mt-1">ARS ${d.price ?? "A acordar"}</p>
        <button class="btn bg-emerald-600 text-xs mt-2 self-start"
                onclick="window.sendContactRequest && window.sendContactRequest('${d.userId}', '${d.title || ""}')">
          Contactar
        </button>
      `;
      list.appendChild(el);
    });
  });
};


/******************************************************
 * E) DASHBOARD INTELIGENTE
 ******************************************************/
window.renderSmartDashboard = async function () {
  const user = ensureUser();
  const box = document.getElementById("dashboard-summary");
  if (!box) return;

  box.innerHTML = `<p class="text-sm text-gray-500">Calculando actividad...</p>`;

  const [postsSnap, reqClientSnap, reqProvSnap, notifSnap] = await Promise.all([
    getDocs(
      query(collection(db, "posts"), where("userId", "==", user.uid))
    ),
    getDocs(
      query(collection(db, "requests"), where("clientId", "==", user.uid))
    ),
    getDocs(
      query(collection(db, "requests"), where("providerId", "==", user.uid))
    ),
    getDocs(
      query(
        collection(db, "notifications"),
        where("userId", "==", user.uid),
        where("seen", "==", false)
      )
    ),
  ]);

  const totalPosts = postsSnap.size;
  const totalClientReq = reqClientSnap.size;
  const totalProvReq = reqProvSnap.size;
  const notifUnread = notifSnap.size;

  box.innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div class="card text-center py-3">
        <p class="text-xs text-gray-500">Tus publicaciones</p>
        <p class="text-2xl font-bold">${totalPosts}</p>
      </div>
      <div class="card text-center py-3">
        <p class="text-xs text-gray-500">Trabajos como cliente</p>
        <p class="text-2xl font-bold">${totalClientReq}</p>
      </div>
      <div class="card text-center py-3">
        <p class="text-xs text-gray-500">Trabajos como proveedor</p>
        <p class="text-2xl font-bold">${totalProvReq}</p>
      </div>
      <div class="card text-center py-3">
        <p class="text-xs text-gray-500">Notificaciones sin leer</p>
        <p class="text-2xl font-bold">${notifUnread}</p>
      </div>
    </div>
  `;
};


/******************************************************
 * F) MAPA AVANZADO (FILTRO DISTANCIA BÁSICO)
 ******************************************************/
window.filterProvidersByDistance = async function (maxKm = 5) {
  const mapEl = document.getElementById("providers-map");
  if (!mapEl || !window.google || !window.providersMap) return;

  if (!navigator.geolocation) {
    alert("Tu navegador no permite obtener tu ubicación");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      // Usamos la cache existente si app.js la expone
      const allProviders = window.allProvidersCache || [];

      function toRad(x) { return x * Math.PI / 180; }
      function dist(aLat, aLng, bLat, bLng) {
        const R = 6371;
        const dLat = toRad(bLat - aLat);
        const dLng = toRad(bLng - aLng);
        const aa =
          Math.sin(dLat/2) * Math.sin(dLat/2) +
          Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) *
          Math.sin(dLng/2) * Math.sin(dLng/2);
        const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1-aa));
        return R * c;
      }

      const near = allProviders.filter((p) => {
        if (!p.location) return false;
        const d = dist(lat, lng, p.location.lat, p.location.lng);
        return d <= maxKm;
      });

      if (window.renderProvidersOnMap) {
        window.renderProvidersOnMap(near);
      }

      if (window.showToast) {
        window.showToast(
          `Mostrando proveedores a menos de ${maxKm} km de tu ubicación`,
          "info"
        );
      }
    },
    () => alert("No se pudo obtener tu ubicación")
  );
};


/******************************************************
 * G) GAMIFICACIÓN (Puntaje simple)
 ******************************************************/
window.recalculateUserScore = async function () {
  const user = ensureUser();

  const [postsSnap, commentsSnap, requestsDoneSnap, reviewsSnap] =
    await Promise.all([
      getDocs(query(collection(db, "posts"), where("userId", "==", user.uid))),
      getDocs(query(collectionGroup(db, "comments"), where("userId", "==", user.uid))).catch(
        () => ({ size: 0 })
      ),
      getDocs(
        query(
          collection(db, "requests"),
          where("clientId", "==", user.uid),
          where("status", "==", "Completado")
        )
      ),
      getDocs(
        query(collection(db, "reviews"), where("targetUserId", "==", user.uid))
      ).catch(() => ({ size: 0 })),
    ]);

  const score =
    postsSnap.size * 5 +
    commentsSnap.size * 2 +
    requestsDoneSnap.size * 10 +
    reviewsSnap.size * 8;

  await updateDoc(doc(db, "users", user.uid), {
    score: score,
    scoreUpdatedAt: serverTimestamp(),
  });

  if (window.showToast) {
    window.showToast(`¡Tu puntaje vecinal ahora es ${score}!`, "success");
  }
};


/******************************************************
 * HOOK PRINCIPAL: se llama desde app.js
 ******************************************************/
window.onAppReadyAdvanced = function () {
  try {
    window.injectBasicSEO();
  } catch {}

  try {
    window.loadMarketItems();
  } catch {}

  try {
    window.renderSmartDashboard();
  } catch {}

  // El resto son opt-in desde la UI (por botones):
  // - openNotificationsCenter()
  // - filterProvidersByDistance()
  // - recalculateUserScore()
};
