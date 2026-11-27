import { FIREBASE_CONFIG, VAPID_KEY, PUSH_ENDPOINT } from "./config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, getDoc, setDoc, addDoc, updateDoc, onSnapshot, query, where, runTransaction, arrayUnion, arrayRemove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ============ utilidades ============ */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
const money = n => 'C$ ' + Number(n || 0).toLocaleString('es-NI', { maximumFractionDigits: 2 });
const sum = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const digits = s => String(s || '').replace(/\D/g, '');
const intl = p => { let d = digits(p); if (d.length === 8) d = '505' + d; return d; };
const telHref = p => 'tel:+' + intl(p);
const waHref = (p, t) => 'https://wa.me/' + intl(p) + (t ? '?text=' + encodeURIComponent(t) : '');
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const mapHref = o => safeUrl(o.mapLink) || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((o.address || '') + ' Nicaragua');
const fmtDate = t => new Date(t).toLocaleString('es-NI', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = t => { const m = Math.floor((Date.now() - t) / 60000); if (m < 1) return 'ahora'; if (m < 60) return 'hace ' + m + ' min'; const h = Math.floor(m / 60); if (h < 24) return 'hace ' + h + ' h'; return 'hace ' + Math.floor(h / 24) + ' d'; };
const newNumber = () => 'JX-' + Date.now().toString(36).slice(-5).toUpperCase();

const ST = {
  nuevo: { label: 'Nuevo', cls: 's-new' },
  aceptado: { label: 'Aceptado', cls: 's-acc' },
  encamino: { label: 'En camino', cls: 's-way' },
  entregado: { label: 'Entregado', cls: 's-done' },
  cancelado: { label: 'Cancelado', cls: 's-cancel' },
  fallido: { label: 'No entregado', cls: 's-fail' }
};
const ACTIVE = ['nuevo', 'aceptado', 'encamino'];
const PAY = { cash: 'Efectivo (productos + envío)', feeonly: 'Pagó productos, cobrar envío', paid: 'Pagado (transferencia)' };
const collectOf = o => o.payment === 'cash' ? num(o.amount) + num(o.fee) : o.payment === 'feeonly' ? num(o.fee) : 0;

const ICONS = {
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;

const RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function myRole() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role; }

    match /users/{uid} {
      allow read: if signedIn();
      allow create: if signedIn() && request.auth.uid == uid
                    && request.resource.data.role in ['negocio','repartidor'];
      allow update: if signedIn() && request.auth.uid == uid
                    && request.resource.data.role == resource.data.role;
    }

    match /orders/{orderId} {
      allow read: if signedIn() && (
        resource.data.businessId == request.auth.uid ||
        resource.data.driverId == request.auth.uid ||
        (myRole() == 'repartidor' && resource.data.status == 'nuevo'));
      allow create: if signedIn() && myRole() == 'negocio'
                    && request.resource.data.businessId == request.auth.uid;
      allow update: if signedIn() && (
        resource.data.businessId == request.auth.uid ||
        (myRole() == 'repartidor' &&
          (resource.data.driverId == request.auth.uid || resource.data.status == 'nuevo')));
      allow delete: if false;
    }
  }
}`;

const AUTHERR = {
  'auth/invalid-email': 'El correo no es válido',
  'auth/user-not-found': 'No existe una cuenta con ese correo',
  'auth/wrong-password': 'Contraseña incorrecta',
  'auth/invalid-credential': 'Correo o contraseña incorrectos',
  'auth/email-already-in-use': 'Ese correo ya está registrado',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres',
  'auth/network-request-failed': 'Sin conexión a internet',
  'auth/too-many-requests': 'Demasiados intentos, espera un momento',
  'auth/operation-not-allowed': 'Falta activar "Correo/contraseña" en Firebase → Authentication',
  'auth/unauthorized-domain': 'Este dominio no está autorizado: agrégalo en Firebase → Authentication → Configuración → Dominios autorizados'
};
const errMsg = e => AUTHERR[e?.code] || (e?.code === 'permission-denied' ? 'Sin permisos: revisa las reglas de Firestore' : (e?.message || 'Ocurrió un error'));

/* ============ estado ============ */
const CFG_KEY = 'jx_fbconfig';
let app, auth, db, me = null, registering = false, authMode = 'login';
let unsubs = [], drivers = [], deferredInstall = null;
const store = { mine: new Map(), avail: new Map() };
const first = { mine: true, avail: true };
const ui = { tab: '', period: 'hoy', draft: null };
const root = $('#app');

/* ============ avisos ============ */
let actx;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
document.addEventListener('click', unlockAudio);
function beep() {
  try {
    if (!actx) return;
    [880, 1175].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * .22;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .4);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + .45);
    });
  } catch { }
}
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 5000 : 3500);
}
function alertNew(msg) {
  beep();
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch { }
  toast(msg, 'new');
  try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification('JALIMA EXPRESS', { body: msg }); } catch { }
}

/* ============ notificaciones push (llegan con la app cerrada) ============ */
const pushSupported = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
async function getPushToken() {
  const reg = await navigator.serviceWorker.ready;
  const m = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js');
  if (!(await m.isSupported())) throw new Error('Este navegador no permite notificaciones push');
  const opts = { serviceWorkerRegistration: reg };
  if (VAPID_KEY) opts.vapidKey = VAPID_KEY;
  return m.getToken(m.getMessaging(app), opts);
}
async function registerPush() {
  const token = await getPushToken();
  if (!token) throw new Error('No se pudo activar: revisa que las notificaciones estén permitidas');
  await updateDoc(doc(db, 'users', me.uid), { fcmTokens: arrayUnion(token) });
  try { localStorage.setItem('jx_fcm', token); } catch { }
  return token;
}
async function enablePush() {
  if (!pushSupported()) { toast('En iPhone primero instala la app: Compartir → Agregar a pantalla de inicio', 'err'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Permiso denegado. Actívalo en los ajustes del sitio en Chrome', 'err'); return; }
  await registerPush();
  toast('Notificaciones activadas en este dispositivo', 'ok');
}
async function dropPushToken() {
  try {
    const t = localStorage.getItem('jx_fcm');
    if (t && me) { await updateDoc(doc(db, 'users', me.uid), { fcmTokens: arrayRemove(t) }); localStorage.removeItem('jx_fcm'); }
  } catch { }
}
async function pushNotify(orderId) {
  try {
    const t = await auth.currentUser.getIdToken();
    await fetch(PUSH_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ orderId }) });
  } catch { }
}

/* ============ instalación como app ============ */
const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
const isStandalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function maybeInstallBanner() {
  if (!me || isStandalone() || LS.get('jx_inst_no') === '1' || $('#installBanner') || $('#orderForm') || document.querySelector('.sheet-wrap')) return;
  const b = document.createElement('div');
  b.id = 'installBanner';
  b.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(66px + env(safe-area-inset-top));z-index:55;max-width:560px;margin:0 auto;background:#222;color:#fff;border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;box-shadow:0 6px 20px rgba(0,0,0,.35)';
  b.innerHTML = '<div><b>Instala la app en tu celular</b><div class="small" style="opacity:.85;margin-top:2px">Así los avisos salen como notificaciones de JALIMA EXPRESS y no de Chrome.</div></div>' +
    '<div class="row gap"><button class="btn primary grow" data-act="installApp" style="min-height:40px">Instalar</button><button class="btn" data-act="installNo" style="min-height:40px">Ahora no</button></div>';
  document.body.appendChild(b);
}
window.addEventListener('appinstalled', () => { deferredInstall = null; const b = $('#installBanner'); if (b) b.remove(); toast('App instalada. Ábrela desde su icono', 'ok'); });

/* ============ hojas / diálogos ============ */
function openSheet(html) {
  closeSheet();
  const w = document.createElement('div');
  w.className = 'sheet-wrap';
  w.innerHTML = `<div class="sheet-bg" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(w);
}
function closeSheet() { document.querySelectorAll('.sheet-wrap').forEach(e => e.remove()); }
function ask({ title, text = '', input = null, ok = 'Aceptar', danger = false }) {
  return new Promise(res => {
    openSheet(`<h3>${esc(title)}</h3>${text ? `<p class="muted" style="margin:0">${esc(text)}</p>` : ''}
      ${input ? `<textarea id="askInput" rows="3" placeholder="${esc(input)}"></textarea>` : ''}
      <div class="row gap"><button class="btn grow" id="askNo">Volver</button><button class="btn grow ${danger ? 'danger' : 'primary'}" id="askYes">${esc(ok)}</button></div>`);
    $('#askNo').onclick = () => { closeSheet(); res(null); };
    $('#askYes').onclick = () => { const v = input ? ($('#askInput').value.trim() || 'Sin motivo') : 'ok'; closeSheet(); res(v); };
  });
}

/* ============ arranque ============ */
function loadConfig() {
  if (FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) return FIREBASE_CONFIG;
  try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch { return null; }
}
function parseConfig(txt) {
  const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  const cfg = {};
  for (const k of keys) {
    const m = new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']').exec(txt);
    if (m) cfg[k] = m[1];
  }
  return cfg.apiKey && cfg.projectId && cfg.appId ? cfg : null;
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
window.addEventListener('online', updateDot);
window.addEventListener('offline', updateDot);
function updateDot() { const d = $('#dot'); if (d) d.className = 'dot' + (navigator.onLine ? '' : ' off'); }

const cfg = loadConfig();
if (!cfg) showSetup(); else start(cfg);

function start(c) {
  try {
    app = initializeApp(c);
    auth = getAuth(app);
    try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
    catch { db = getFirestore(app); }
  } catch (e) { showSetup('La configuración de Firebase no es válida: ' + errMsg(e)); return; }

  onAuthStateChanged(auth, async user => {
    if (registering) return;
    if (!user) { me = null; stopListeners(); showAuth(); return; }
    try {
      const s = await getDoc(doc(db, 'users', user.uid));
      if (!s.exists()) { await signOut(auth); showAuth('Esta cuenta no tiene perfil. Regístrate de nuevo con otro correo.'); return; }
      me = { uid: user.uid, email: user.email, ...s.data() };
      enterApp();
    } catch (e) { showAuth(errMsg(e)); }
  });
}

/* ============ pantallas: configuración ============ */
function showSetup(msg = '') {
  root.innerHTML = `
  <div class="hero"><div class="logo"><i>J</i><span>JALIMA EXPRESS</span></div><p>Conecta la app con tu proyecto de Firebase (una sola vez)</p></div>
  <div class="panel wide stack">
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <ol class="steps">
      <li>Entra a <b>console.firebase.google.com</b> y crea un proyecto.</li>
      <li>Añade una <b>app web</b> (icono &lt;/&gt;) y copia la configuración que te muestra.</li>
      <li><b>Authentication</b> → Comenzar → activa <b>Correo electrónico/contraseña</b>.</li>
      <li><b>Firestore Database</b> → Crear base de datos (modo producción).</li>
      <li>En Firestore → pestaña <b>Reglas</b>, pega las reglas de abajo y publica.</li>
      <li>Pega aquí la configuración del paso 2 y guarda.</li>
    </ol>
    <pre id="rulesBox">${esc(RULES)}</pre>
    <button class="btn" data-act="copyRules">Copiar reglas de seguridad</button>
    <label>Configuración de Firebase
      <textarea id="cfgText" rows="8" placeholder='const firebaseConfig = {&#10;  apiKey: "...",&#10;  authDomain: "...",&#10;  projectId: "...",&#10;  appId: "..."&#10;};'></textarea>
    </label>
    <div class="err" id="cfgErr"></div>
    <button class="btn primary big" data-act="saveCfg">Guardar y continuar</button>
  </div>`;
}

/* ============ pantallas: acceso ============ */
function showAuth(msg = '') {
  closeSheet();
  const reg = authMode === 'register';
  root.innerHTML = `
  <div class="hero"><div class="logo"><i>J</i><span>JALIMA EXPRESS</span></div><p>Pedidos y entregas, en tiempo real</p></div>
  <div class="panel">
    <div class="tabs"><button data-act="authTab" data-id="login" class="${reg ? '' : 'on'}">Entrar</button><button data-act="authTab" data-id="register" class="${reg ? 'on' : ''}">Crear cuenta</button></div>
    <form id="authForm" class="stack" autocomplete="on">
      ${reg ? `
      <div class="roles">
        <label><input type="radio" name="role" value="negocio" checked><b>Negocio</b><span>Recibo y envío pedidos</span></label>
        <label><input type="radio" name="role" value="repartidor"><b>Repartidor</b><span>Hago las entregas</span></label>
      </div>
      <label>Tu nombre<input name="name" required autocomplete="name" placeholder="Nombre y apellido"></label>
      <label id="bizWrap">Nombre del negocio<input name="businessName" placeholder="Ej: Pizzería Jalima"></label>
      <label>Teléfono / WhatsApp<input name="phone" type="tel" inputmode="tel" required autocomplete="tel" placeholder="8888 8888"></label>` : ''}
      <label>Correo electrónico<input name="email" type="email" required autocomplete="email" inputmode="email"></label>
      <label>Contraseña<input name="password" type="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
      <div class="err" id="authErr">${esc(msg)}</div>
      <button class="btn primary big" type="submit">${reg ? 'Crear cuenta' : 'Entrar'}</button>
      ${reg ? '' : '<button class="btn" type="button" data-act="resetPass">Olvidé mi contraseña</button>'}
    </form>
  </div>`;
}

async function onAuthSubmit(form) {
  const f = new FormData(form), email = f.get('email').trim(), pass = f.get('password');
  const btn = form.querySelector('[type=submit]'); btn.disabled = true; $('#authErr').textContent = '';
  unlockAudio();
  try {
    if (authMode === 'register') {
      const role = f.get('role');
      registering = true;
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const profile = { name: f.get('name').trim(), phone: f.get('phone').trim(), role, businessName: role === 'negocio' ? (f.get('businessName') || '').trim() : '', createdAt: Date.now() };
      await setDoc(doc(db, 'users', cred.user.uid), profile);
      me = { uid: cred.user.uid, email, ...profile };
      registering = false;
      enterApp();
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (e) {
    registering = false;
    $('#authErr') && ($('#authErr').textContent = errMsg(e));
    btn.disabled = false;
  }
}

/* ============ app principal ============ */
const isBiz = () => me.role === 'negocio';
function enterApp() {
  ui.tab = isBiz() ? 'pedidos' : 'nuevos';
  first.mine = first.avail = true;
  renderShell(); renderNav(); renderContent();
  startListeners();
  setTimeout(maybeInstallBanner, 3000);
  if (pushSupported() && Notification.permission === 'granted') registerPush().catch(() => { });
  else if ('Notification' in window && Notification.permission === 'default') setTimeout(() => toast('Activa las notificaciones en tu perfil (arriba a la derecha) para recibir avisos con la app cerrada'), 1500);
}
function renderShell() {
  root.innerHTML = `
  <header class="top"><div class="wrap">
    <div class="logo"><i>J</i><span>JALIMA EXPRESS</span><span class="chip">${isBiz() ? 'NEGOCIO' : 'REPARTIDOR'}</span></div>
    <div class="row"><span id="dot" class="dot ${navigator.onLine ? '' : 'off'}" title="Conexión"></span><button class="iconbtn" data-act="menu" aria-label="Menú">${ico('user')}</button></div>
  </div></header>
  <main><div class="wrap" id="content"></div></main>
  <nav class="bottom"><div class="wrap" id="nav"></div></nav>`;
}
function tabsDef() {
  return isBiz()
    ? [['pedidos', 'Pedidos', 'list'], ['nuevo', 'Nuevo', 'plus'], ['historial', 'Historial', 'chart']]
    : [['nuevos', 'Nuevos', 'inbox'], ['encurso', 'En curso', 'route'], ['historial', 'Historial', 'chart']];
}
function counts() {
  if (isBiz()) return { pedidos: [...store.mine.values()].filter(o => ACTIVE.includes(o.status)).length };
  return { nuevos: availList().length, encurso: myActive().length };
}
function renderNav() {
  const c = counts();
  const nav = $('#nav'); if (!nav) return;
  nav.innerHTML = tabsDef().map(([id, label, ic]) =>
    `<button data-act="tab" data-id="${id}" class="${ui.tab === id ? 'on' : ''}">${ico(ic)}<span>${label}</span>${c[id] ? `<i class="badge">${c[id]}</i>` : ''}</button>`).join('');
  const n = isBiz() ? 0 : (c.nuevos || 0);
  document.title = (n ? `(${n}) ` : '') + 'JALIMA EXPRESS';
}
function refresh() { if (!me) return; renderNav(); if (ui.tab !== 'nuevo') renderContent(); }

/* ---- listas ---- */
const availList = () => [...store.avail.values()].filter(o => o.status === 'nuevo' && (!o.assignedTo || o.assignedTo === me.uid)).sort((a, b) => a.createdAt - b.createdAt);
const myActive = () => [...store.mine.values()].filter(o => ['aceptado', 'encamino'].includes(o.status)).sort((a, b) => a.updatedAt - b.updatedAt);
const ts = o => o.finishedAt || o.createdAt;
function periodStart() {
  const d = new Date();
  if (ui.period === 'hoy') return d.setHours(0, 0, 0, 0);
  if (ui.period === '7d') return Date.now() - 7 * 864e5;
  if (ui.period === 'mes') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return 0;
}
const histList = () => [...store.mine.values()].filter(o => !ACTIVE.includes(o.status) && ts(o) >= periodStart()).sort((a, b) => ts(b) - ts(a));
function stats(list) {
  const del = list.filter(o => o.status === 'entregado');
  return {
    total: list.length, delivered: del.length,
    failed: list.filter(o => o.status === 'cancelado' || o.status === 'fallido').length,
    sales: sum(del, o => o.amount), fees: sum(del, o => o.fee),
    handover: sum(del.filter(o => o.payment === 'cash'), o => o.amount)
  };
}

/* ---- tarjetas ---- */
function cardHtml(o) {
  const st = ST[o.status] || ST.nuevo, coll = collectOf(o), biz = isBiz();
  const phone = o.customerPhone;
  let btns = '';
  if (biz) {
    if (o.driverPhone && ACTIVE.includes(o.status)) btns += `<a class="btn grow" href="${telHref(o.driverPhone)}">Llamar repartidor</a>`;
    if (ACTIVE.includes(o.status)) btns += `<button class="btn danger" data-act="cancel" data-id="${o.id}">Cancelar</button>`;
    if (!ACTIVE.includes(o.status)) btns += `<button class="btn grow" data-act="repeat" data-id="${o.id}">Repetir pedido</button>`;
    btns += `<button class="btn" data-act="share" data-id="${o.id}">Compartir</button>`;
  } else {
    if (o.status === 'nuevo') btns += `<button class="btn primary grow" data-act="accept" data-id="${o.id}">Aceptar pedido</button>`;
    if (o.status === 'aceptado') btns += `<button class="btn primary grow" data-act="start" data-id="${o.id}">Salí a entregar</button><button class="btn" data-act="release" data-id="${o.id}">Soltar</button>`;
    if (o.status === 'encamino') btns += `<button class="btn ok grow" data-act="deliver" data-id="${o.id}">Entregado</button><button class="btn danger" data-act="fail" data-id="${o.id}">No se pudo</button>`;
    if (['aceptado', 'encamino'].includes(o.status)) btns += `<a class="btn" href="${esc(mapHref(o))}" target="_blank" rel="noopener">Mapa</a><a class="btn" href="${telHref(phone)}">Llamar</a><a class="btn" href="${esc(waHref(phone))}" target="_blank" rel="noopener">WhatsApp</a>`;
  }
  btns += `<button class="btn" data-act="detail" data-id="${o.id}">Detalle</button>`;
  return `<article class="card">
    <div class="row between"><span class="num">${esc(o.number)}</span><span class="pill ${st.cls}">${st.label}</span></div>
    <div class="muted small">${ago(o.createdAt)}${biz ? '' : ' · ' + esc(o.businessName)}</div>
    <div class="cust"><b>${esc(o.customerName)}</b></div>
    <div class="addr">${esc(o.address)}</div>
    ${o.reference ? `<div class="muted small">Ref: ${esc(o.reference)}</div>` : ''}
    <div class="note">${esc(o.items)}</div>
    ${o.notes ? `<div class="muted small" style="margin-top:6px">Nota: ${esc(o.notes)}</div>` : ''}
    <div class="kv">
      <div><span>Productos</span><span>${money(o.amount)}</span></div>
      <div><span>Envío</span><span>${money(o.fee)}</span></div>
      <div class="big"><span>${o.payment === 'paid' ? 'Ya pagado' : 'Cobrar al cliente'}</span><span>${money(coll)}</span></div>
    </div>
    ${biz && o.driverName ? `<div class="muted small" style="margin-top:8px">Repartidor: <b>${esc(o.driverName)}</b></div>` : ''}
    ${o.cancelReason && (o.status === 'cancelado' || o.status === 'fallido') ? `<div class="muted small" style="margin-top:6px">Motivo: ${esc(o.cancelReason)}</div>` : ''}
    <div class="actions">${btns}</div>
  </article>`;
}
const emptyHtml = (t, s) => `<div class="empty"><b>${t}</b>${s}</div>`;
function statsHtml(list) {
  const s = stats(list);
  if (isBiz()) return `<div class="stats">
    <div class="stat hl"><b>${s.delivered}</b><span>Entregados</span></div>
    <div class="stat"><b>${s.failed}</b><span>Cancelados / fallidos</span></div>
    <div class="stat"><b>${money(s.sales)}</b><span>Ventas (productos)</span></div>
    <div class="stat"><b>${money(s.fees)}</b><span>Envíos</span></div>
    <div class="stat" style="grid-column:1/-1"><b>${money(s.handover)}</b><span>Efectivo a recibir de repartidores</span></div></div>`;
  return `<div class="stats">
    <div class="stat hl"><b>${s.delivered}</b><span>Entregas</span></div>
    <div class="stat hl"><b>${money(s.fees)}</b><span>Mis ganancias (envíos)</span></div>
    <div class="stat"><b>${s.failed}</b><span>No entregados</span></div>
    <div class="stat"><b>${money(s.handover)}</b><span>Efectivo a entregar al negocio</span></div></div>`;
}

/* ---- contenido por pestaña ---- */
function renderContent() {
  const c = $('#content'); if (!c) return;
  const t = ui.tab;
  if (isBiz()) {
    if (t === 'pedidos') {
      const l = [...store.mine.values()].filter(o => ACTIVE.includes(o.status)).sort((a, b) => b.createdAt - a.createdAt);
      c.innerHTML = `<h2 style="margin-bottom:12px">Pedidos activos</h2>` + (l.length ? l.map(cardHtml).join('') : emptyHtml('No hay pedidos activos', 'Toca "Nuevo" para crear el primero.'));
    } else if (t === 'nuevo') { c.innerHTML = formHtml(); computePreview(); }
    else c.innerHTML = historyHtml();
  } else {
    if (t === 'nuevos') {
      const l = availList();
      c.innerHTML = `<h2 style="margin-bottom:12px">Pedidos nuevos</h2>` + (l.length ? l.map(cardHtml).join('') : emptyHtml('Sin pedidos por ahora', 'Te avisaremos con un sonido cuando llegue uno.'));
    } else if (t === 'encurso') {
      const l = myActive();
      c.innerHTML = `<h2 style="margin-bottom:12px">Mis entregas en curso</h2>` + (l.length ? l.map(cardHtml).join('') : emptyHtml('Nada en curso', 'Acepta un pedido en la pestaña "Nuevos".'));
    } else c.innerHTML = historyHtml();
  }
}
function historyHtml() {
  const l = histList();
  const opt = (v, t) => `<option value="${v}" ${ui.period === v ? 'selected' : ''}>${t}</option>`;
  return `<div class="row between" style="margin-bottom:12px"><h2>Resumen</h2>
    <select id="periodSel" style="width:auto">${opt('hoy', 'Hoy')}${opt('7d', 'Últimos 7 días')}${opt('mes', 'Este mes')}${opt('todo', 'Todo')}</select></div>
    ${statsHtml(l)}
    ${isBiz() && l.length ? `<button class="btn" style="width:100%;margin-bottom:14px" data-act="csv">Descargar CSV (Excel)</button>` : ''}
    ${l.length ? l.map(cardHtml).join('') : emptyHtml('Sin movimientos', 'Aquí aparecerán los pedidos terminados.')}`;
}

/* ---- formulario de pedido ---- */
const selAttr = (a, b) => a === b ? 'selected' : '';
function formHtml() {
  const d = ui.draft || {}, fee = d.fee ?? (localStorage.getItem('jx_fee') || '50');
  return `<form id="orderForm" class="stack" autocomplete="off">
    <h2>Nuevo pedido</h2>
    <label>Nombre del cliente<input name="customerName" required value="${esc(d.customerName)}" placeholder="Ej: María López"></label>
    <label>Teléfono del cliente<input name="customerPhone" type="tel" inputmode="tel" required value="${esc(d.customerPhone)}" placeholder="8888 8888"></label>
    <label>Dirección<textarea name="address" rows="2" required placeholder="Barrio, calle, número de casa">${esc(d.address)}</textarea></label>
    <label>Referencia (cómo llegar)<input name="reference" value="${esc(d.reference)}" placeholder="Ej: del semáforo 2 cuadras al lago"></label>
    <label>Link de ubicación (opcional)<input name="mapLink" type="url" inputmode="url" value="${esc(d.mapLink)}" placeholder="Pega el link de Google Maps"></label>
    <label>Productos / detalle del pedido<textarea name="items" rows="3" required placeholder="Ej: 2 pizzas grandes, 1 gaseosa">${esc(d.items)}</textarea></label>
    <div class="two">
      <label>Valor productos (C$)<input name="amount" type="number" inputmode="decimal" min="0" step="any" value="${esc(d.amount ?? 0)}"></label>
      <label>Costo de envío (C$)<input name="fee" type="number" inputmode="decimal" min="0" step="any" value="${esc(fee)}"></label>
    </div>
    <label>Forma de pago<select name="payment">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${selAttr(k, d.payment || 'cash')}>${v}</option>`).join('')}</select></label>
    <label>Asignar a<select name="assignedTo"><option value="">Cualquier repartidor disponible</option>${drivers.map(r => `<option value="${esc(r.uid)}">${esc(r.name)}</option>`).join('')}</select></label>
    <label>Notas para el repartidor<input name="notes" value="${esc(d.notes)}" placeholder="Ej: llamar al llegar"></label>
    <div class="total"><span>Cobrar al cliente</span><strong id="collectPreview">C$ 0</strong></div>
    <button class="btn primary big" type="submit">Enviar pedido</button>
  </form>`;
}
function computePreview() {
  const f = $('#orderForm'); if (!f) return;
  const o = { amount: f.amount.value, fee: f.fee.value, payment: f.payment.value };
  $('#collectPreview').textContent = money(collectOf(o));
}
async function submitOrder(form) {
  const f = new FormData(form), btn = form.querySelector('[type=submit]');
  const customerPhone = f.get('customerPhone').trim();
  if (digits(customerPhone).length < 8) { toast('Revisa el teléfono del cliente', 'err'); return; }
  btn.disabled = true;
  const now = Date.now(), aid = f.get('assignedTo'), drv = drivers.find(x => x.uid === aid);
  const data = {
    number: newNumber(), businessId: me.uid, businessName: me.businessName || me.name, businessPhone: me.phone || '',
    customerName: f.get('customerName').trim(), customerPhone, address: f.get('address').trim(), reference: f.get('reference').trim(),
    mapLink: safeUrl(f.get('mapLink').trim()), items: f.get('items').trim(), notes: f.get('notes').trim(),
    amount: num(f.get('amount')), fee: num(f.get('fee')), payment: f.get('payment'),
    status: 'nuevo', assignedTo: aid || '', assignedName: drv ? drv.name : '', driverId: '', driverName: '', driverPhone: '',
    createdAt: now, updatedAt: now, history: [{ s: 'nuevo', t: now, by: me.name }]
  };
  try {
    const ref = await addDoc(collection(db, 'orders'), data);
    pushNotify(ref.id);
    localStorage.setItem('jx_fee', String(data.fee));
    ui.draft = null; ui.tab = 'pedidos';
    toast('Pedido ' + data.number + ' enviado', 'ok');
    renderNav(); renderContent();
  } catch (e) { toast(errMsg(e), 'err'); btn.disabled = false; }
}

/* ============ acciones sobre pedidos ============ */
const getOrder = id => store.mine.get(id) || store.avail.get(id);
async function setStatus(o, status, extra = {}, note = '') {
  const now = Date.now();
  const upd = { status, updatedAt: now, history: arrayUnion({ s: status, t: now, by: me.name, ...(note ? { note } : {}) }), ...extra };
  if (['entregado', 'cancelado', 'fallido'].includes(status)) upd.finishedAt = now;
  await updateDoc(doc(db, 'orders', o.id), upd);
  pushNotify(o.id);
}
async function acceptOrder(id) {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'orders', id), s = await tx.get(ref);
    if (!s.exists()) throw new Error('El pedido ya no existe');
    const o = s.data(), now = Date.now();
    if (o.status !== 'nuevo') throw new Error('Otro repartidor ya tomó este pedido');
    if (o.assignedTo && o.assignedTo !== me.uid) throw new Error('Este pedido está asignado a otro repartidor');
    tx.update(ref, { status: 'aceptado', driverId: me.uid, driverName: me.name, driverPhone: me.phone || '', updatedAt: now, history: [...(o.history || []), { s: 'aceptado', t: now, by: me.name }] });
  });
  pushNotify(id); toast('Pedido aceptado', 'ok'); ui.tab = 'encurso'; renderNav(); renderContent();
}
function orderText(o) {
  return `PEDIDO ${o.number} - ${o.businessName}\nCliente: ${o.customerName} (${o.customerPhone})\nDirección: ${o.address}${o.reference ? '\nReferencia: ' + o.reference : ''}\nDetalle: ${o.items}\nCobrar: ${money(collectOf(o))}${o.notes ? '\nNota: ' + o.notes : ''}\nUbicación: ${mapHref(o)}`;
}
function detailHtml(o) {
  const st = ST[o.status];
  return `<div class="row between"><h3>${esc(o.number)}</h3><span class="pill ${st.cls}">${st.label}</span></div>
    <div><b>${esc(o.customerName)}</b> · <a href="${telHref(o.customerPhone)}">${esc(o.customerPhone)}</a></div>
    <div>${esc(o.address)}${o.reference ? `<br><span class="muted">Ref: ${esc(o.reference)}</span>` : ''}</div>
    <div class="note">${esc(o.items)}</div>
    <div class="kv"><div><span>Pago</span><span>${esc(PAY[o.payment] || '')}</span></div><div><span>Negocio</span><span>${esc(o.businessName)}${o.businessPhone ? ` · <a href="${telHref(o.businessPhone)}">llamar</a>` : ''}</span></div>${o.driverName ? `<div><span>Repartidor</span><span>${esc(o.driverName)}</span></div>` : ''}</div>
    <b>Historial</b>
    <ul class="tl">${(o.history || []).slice().sort((a, b) => a.t - b.t).map(h => `<li><b>${(ST[h.s] || {}).label || esc(h.s)}</b> · ${fmtDate(h.t)}<br><span class="muted small">${esc(h.by || '')}${h.note ? ' — ' + esc(h.note) : ''}</span></li>`).join('')}</ul>
    <button class="btn big" data-act="closeSheet">Cerrar</button>`;
}
function downloadCsv() {
  const l = histList(), q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Numero', 'Fecha', 'Estado', 'Cliente', 'Telefono', 'Direccion', 'Detalle', 'Productos', 'Envio', 'Pago', 'Repartidor']];
  l.forEach(o => rows.push([o.number, fmtDate(ts(o)), ST[o.status].label, o.customerName, o.customerPhone, o.address, o.items, o.amount, o.fee, PAY[o.payment], o.driverName]));
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jalima-express-pedidos.csv'; a.click();
}
function menuHtml() {
  const canNotif = !('Notification' in window) || Notification.permission !== 'granted';
  return `<h3>${esc(me.name)}</h3><div class="muted small" style="margin-top:-6px">${esc(me.email)} · ${isBiz() ? 'Negocio' : 'Repartidor'}</div>
    <div class="note small">${isStandalone() ? 'App instalada: los avisos salen como JALIMA EXPRESS.' : 'Estás en el navegador: instala la app para que los avisos salgan como JALIMA EXPRESS y no como Chrome.'}</div>
    <form id="profileForm" class="stack">
      <label>Nombre<input name="name" required value="${esc(me.name)}"></label>
      ${isBiz() ? `<label>Nombre del negocio<input name="businessName" value="${esc(me.businessName)}"></label>` : ''}
      <label>Teléfono / WhatsApp<input name="phone" type="tel" required value="${esc(me.phone)}"></label>
      <button class="btn primary" type="submit">Guardar perfil</button>
    </form>
    ${canNotif ? '<button class="btn" data-act="notif">Activar notificaciones (con la app cerrada)</button>' : ''}
    ${deferredInstall ? '<button class="btn" data-act="install">Instalar app en este dispositivo</button>' : ''}
    <button class="btn danger" data-act="logout">Cerrar sesión</button>
    <button class="btn small" data-act="resetCfg" style="min-height:36px">Cambiar proyecto de Firebase</button>
    <button class="btn" data-act="closeSheet">Cerrar</button>`;
}

/* ============ tiempo real ============ */
function stopListeners() { unsubs.forEach(u => { try { u(); } catch { } }); unsubs = []; store.mine.clear(); store.avail.clear(); }
function startListeners() {
  stopListeners();
  const onErr = e => toast(errMsg(e), 'err');
  const mapOf = snap => new Map(snap.docs.map(d => [d.id, { id: d.id, ...d.data() }]));

  unsubs.push(onSnapshot(query(collection(db, 'orders'), where(isBiz() ? 'businessId' : 'driverId', '==', me.uid)), snap => {
    snap.docChanges().forEach(ch => {
      if (first.mine || ch.doc.metadata.hasPendingWrites) return;
      const o = { id: ch.doc.id, ...ch.doc.data() }, prev = store.mine.get(o.id);
      if (ch.type === 'modified' && prev && prev.status !== o.status) {
        if (isBiz()) {
          if (o.status === 'aceptado') alertNew(`${o.driverName} aceptó el pedido ${o.number}`);
          else if (o.status === 'encamino') alertNew(`Pedido ${o.number} va en camino`);
          else if (o.status === 'entregado') alertNew(`Pedido ${o.number} entregado`);
          else if (o.status === 'fallido') alertNew(`Pedido ${o.number} no se pudo entregar`);
          else if (o.status === 'nuevo') alertNew(`El repartidor soltó el pedido ${o.number}`);
        } else if (o.status === 'cancelado') alertNew(`El negocio canceló el pedido ${o.number}`);
      }
    });
    first.mine = false; store.mine = mapOf(snap); refresh();
  }, onErr));

  if (isBiz()) {
    unsubs.push(onSnapshot(query(collection(db, 'users'), where('role', '==', 'repartidor')), snap => {
      drivers = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    }, () => { }));
  } else {
    unsubs.push(onSnapshot(query(collection(db, 'orders'), where('status', '==', 'nuevo')), snap => {
      snap.docChanges().forEach(ch => {
        if (first.avail || ch.type !== 'added' || ch.doc.metadata.hasPendingWrites) return;
        const o = ch.doc.data();
        if (!o.assignedTo || o.assignedTo === me.uid) alertNew(`Nuevo pedido de ${o.businessName}`);
      });
      first.avail = false; store.avail = mapOf(snap); refresh();
    }, onErr));
  }
}
setInterval(() => { if (me && ui.tab !== 'nuevo' && !document.querySelector('.sheet-wrap')) renderContent(); }, 60000);

/* ============ eventos ============ */
async function guard(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(errMsg(e), 'err'); }
  finally { if (btn && btn.isConnected) btn.disabled = false; }
}
const H = {
  tab: id => { ui.tab = id; renderNav(); renderContent(); window.scrollTo(0, 0); },
  closeSheet,
  reloadNow: () => location.reload(),
  installNo: () => { LS.set('jx_inst_no', '1'); const b = $('#installBanner'); if (b) b.remove(); },
  installApp: async () => {
    const b = $('#installBanner'); if (b) b.remove();
    if (deferredInstall) { deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch { } deferredInstall = null; return; }
    openSheet('<h3>Cómo instalar la app</h3>' + (isIOS()
      ? '<p style="margin:0">En iPhone usa <b>Safari</b>: toca el botón <b>Compartir</b> y elige <b>Agregar a pantalla de inicio</b>.</p>'
      : '<p style="margin:0">En Chrome toca el menú <b>⋮</b> y elige <b>Instalar app</b> (no "Agregar a pantalla de inicio").</p><p class="muted small" style="margin:0">Si ya la instalaste, ábrela desde su icono en la pantalla de inicio: ahí los avisos salen como JALIMA EXPRESS.</p>') +
      '<button class="btn primary big" data-act="closeSheet">Entendido</button>');
  },
  authTab: id => { authMode = id; showAuth(); },
  copyRules: async () => { try { await navigator.clipboard.writeText(RULES); toast('Reglas copiadas', 'ok'); } catch { const p = $('#rulesBox'); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selecciona y copia el texto'); } },
  saveCfg: () => {
    const c = parseConfig($('#cfgText').value);
    if (!c) { $('#cfgErr').textContent = 'No encontré apiKey, projectId y appId. Pega la configuración completa.'; return; }
    localStorage.setItem(CFG_KEY, JSON.stringify(c)); location.reload();
  },
  resetCfg: async () => { if (await ask({ title: '¿Cambiar de proyecto?', text: 'Se cerrará la sesión y deberás pegar otra configuración.', ok: 'Continuar', danger: true })) { localStorage.removeItem(CFG_KEY); try { await signOut(auth); } catch { } location.reload(); } },
  resetPass: async () => { const em = $('#authForm [name=email]').value.trim(); if (!em) { $('#authErr').textContent = 'Escribe tu correo primero'; return; } try { await sendPasswordResetEmail(auth, em); toast('Te enviamos un correo para restablecer la contraseña', 'ok'); } catch (e) { $('#authErr').textContent = errMsg(e); } },
  menu: () => openSheet(menuHtml()),
  logout: async () => { closeSheet(); await dropPushToken(); await signOut(auth); },
  notif: async () => { closeSheet(); try { await enablePush(); } catch (e) { toast(errMsg(e), 'err'); } },
  install: async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } closeSheet(); },
  csv: downloadCsv,
  detail: id => { const o = getOrder(id); if (o) openSheet(detailHtml(o)); },
  share: async id => {
    const o = getOrder(id); if (!o) return; const t = orderText(o);
    try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Pedido copiado', 'ok'); } } catch { }
  },
  repeat: id => { const o = getOrder(id); if (!o) return; ui.draft = { customerName: o.customerName, customerPhone: o.customerPhone, address: o.address, reference: o.reference, mapLink: o.mapLink, items: o.items, amount: o.amount, fee: o.fee, payment: o.payment, notes: o.notes }; ui.tab = 'nuevo'; renderNav(); renderContent(); window.scrollTo(0, 0); },
  accept: (id, b) => guard(b, () => acceptOrder(id)),
  start: (id, b) => guard(b, async () => { await setStatus(getOrder(id), 'encamino'); toast('En camino', 'ok'); }),
  release: (id, b) => guard(b, async () => { if (await ask({ title: '¿Soltar este pedido?', text: 'Volverá a la lista de pedidos nuevos.', ok: 'Soltar', danger: true })) await setStatus(getOrder(id), 'nuevo', { driverId: '', driverName: '', driverPhone: '' }, 'Soltado por el repartidor'); }),
  deliver: (id, b) => guard(b, async () => { const o = getOrder(id); if (await ask({ title: '¿Confirmar entrega?', text: collectOf(o) ? 'Debes haber cobrado ' + money(collectOf(o)) + '.' : 'No hay nada que cobrar.', ok: 'Sí, entregado' })) { await setStatus(o, 'entregado'); toast('Entrega registrada', 'ok'); } }),
  fail: (id, b) => guard(b, async () => { const r = await ask({ title: 'No se pudo entregar', text: 'Cuéntale al negocio qué pasó.', input: 'Ej: el cliente no contestó', ok: 'Registrar', danger: true }); if (r) await setStatus(getOrder(id), 'fallido', { cancelReason: r }, r); }),
  cancel: (id, b) => guard(b, async () => { const r = await ask({ title: '¿Cancelar este pedido?', text: 'El repartidor será avisado.', input: 'Motivo de la cancelación', ok: 'Cancelar pedido', danger: true }); if (r) await setStatus(getOrder(id), 'cancelado', { cancelReason: r }, r); })
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const fn = H[t.dataset.act]; if (fn) fn(t.dataset.id, t, e);
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'authForm') { e.preventDefault(); onAuthSubmit(f); }
  else if (f.id === 'orderForm') { e.preventDefault(); submitOrder(f); }
  else if (f.id === 'profileForm') {
    e.preventDefault();
    const d = new FormData(f), upd = { name: d.get('name').trim(), phone: d.get('phone').trim() };
    if (isBiz()) upd.businessName = (d.get('businessName') || '').trim();
    guard(f.querySelector('[type=submit]'), async () => { await updateDoc(doc(db, 'users', me.uid), upd); Object.assign(me, upd); toast('Perfil actualizado', 'ok'); closeSheet(); });
  }
});
document.addEventListener('input', e => { if (e.target.closest('#orderForm')) computePreview(); });
document.addEventListener('change', e => {
  if (e.target.id === 'periodSel') { ui.period = e.target.value; renderContent(); }
  if (e.target.name === 'role') { const w = $('#bizWrap'); if (w) w.classList.toggle('hidden', e.target.value !== 'negocio'); }
  if (e.target.closest('#orderForm')) computePreview();
});

/* ============ actualización automática ============ */
// Revisa cada cierto tiempo si subiste archivos nuevos (por su "huella" en el servidor).
// Si cambiaron, muestra un aviso con el botón "Actualizar": nunca recarga sola.
const WATCH = ['./index.html', './js/app.js', './js/config.js', './css/styles.css', './sw.js'];
let baseSig = null;
async function siteSignature() {
  try {
    const parts = await Promise.all(WATCH.map(async u => {
      const r = await fetch(u, { method: 'HEAD', cache: 'no-store' });
      if (!r.ok) throw new Error('x');
      return r.headers.get('etag') || r.headers.get('last-modified') || r.headers.get('content-length') || '';
    }));
    return parts.every(Boolean) ? parts.join('|') : null;
  } catch { return null; }
}
function showUpdateBanner() {
  if ($('#updBanner')) return;
  const b = document.createElement('div');
  b.id = 'updBanner';
  b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:55;max-width:560px;margin:0 auto;background:#222;color:#fff;border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:12px;box-shadow:0 6px 20px rgba(0,0,0,.35)';
  b.innerHTML = '<div style="flex:1"><b>Hay una actualización de la app</b><div class="small" style="opacity:.85;margin-top:2px">Toca Actualizar para tener la última versión.</div></div><button class="btn primary" data-act="reloadNow" style="min-height:40px">Actualizar</button>';
  document.body.appendChild(b);
}
async function checkUpdate() {
  const sig = await siteSignature();
  if (!sig) return;
  if (baseSig === null) { baseSig = sig; return; }
  if (sig !== baseSig) {
    try { navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => { }); } catch { }
    showUpdateBanner();
  }
}
checkUpdate();
setInterval(() => { if (!document.hidden) checkUpdate(); }, 120000);
window.addEventListener('online', checkUpdate);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
try { navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'update') checkUpdate(); }); } catch { }

/* ============ service worker (instalación y modo sin conexión) ============ */
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
