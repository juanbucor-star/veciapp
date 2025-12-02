import './core.js';
import './onboarding-ultra.js';
// main.js — Punto de entrada único
// Importa el app base (monolito) y los módulos avanzados.
// IMPORTANTE: app.js es la fuente de verdad. Los módulos extra
// solo se cuelgan de window.* expuesto por app.js.

import './app.js';
import './advanced.js';

// En el futuro, si sumamos más módulos, simplemente agregalos acá:
// import './otro-modulo.js';
