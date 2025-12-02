
/* core.js */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyBlAEXAB35QYWce77NPXJaC83BcB2AdZ8g",
  authDomain: "vecinos-unidos-6c135.firebaseapp.com",
  projectId: "vecinos-unidos-6c135",
  storageBucket: "vecinos-unidos-6c135.appspot.com",
  messagingSenderId: "589070289949",
  appId: "1:589070289949:web:35232f9dcb2c97097f4af4"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

window.firebaseApp = app;
window.auth = auth;
window.db = db;
window.storage = storage;

onAuthStateChanged(auth, (user)=>{ window.currentUser = user||null; });
