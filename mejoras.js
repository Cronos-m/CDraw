'use strict';
/* Almacenamiento grande en IndexedDB */
let db = null;
const idb = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
const store = mode => db.transaction('kv', mode).objectStore('kv');
async function loadDB() {
  const open = indexedDB.open('cdraw', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  db = await idb(open);
  for (const key of [KEYS.gallery, KEYS.magic]) {
    let raw = await idb(store('readonly').get(key));
    const old = storageOK ? localStorage.getItem(key) : null;
    if (raw === undefined && old) { await idb(store('readwrite').put(old, key)); raw = old; }
    if (raw !== undefined && old) localStorage.removeItem(key);
    bigStore[key] = raw || '';
  }
}

/* Secreto: sin avisos delatores */
const baseToast = toast;
toast = msg => { if (!/escucha|micrófono|voz/i.test(msg)) baseToast(msg); };
const magicCard = $('magicList').closest('.card');
const secretos = [magicCard, $('tutorialCard')];
const ocultar = v => secretos.forEach(el => el.classList.toggle('hidden', v));
magicCard.parentElement.prepend(magicCard);
magicCard.querySelector('.magic-form').insertAdjacentHTML('beforebegin', '<img id="magicPreview" alt="Dibujo actual">');
let toque = 0, desdeLienzo = false;
document.querySelector('.app-header').addEventListener('pointerup', e => {
  if (e.target.closest('button') || !e.isPrimary) return;
  if (e.timeStamp - toque > 500) { toque = e.timeStamp; return; }
  toque = 0;
  if (state.view !== 'settings') desdeLienzo = state.view === 'canvas';
  const hayLienzo = canvas.width > 0 && state.history.length > 0;
  $('magicPreview').classList.toggle('hidden', !hayLienzo);
  if (hayLienzo) $('magicPreview').src = canvas.toDataURL();
  navigate('settings'); ocultar(false); window.scrollTo(0, 0);
  if (desdeLienzo) $('magicWord').focus();
});
$('magicWord').addEventListener('keydown', e => { if (e.key === 'Enter') $('magicSaveButton').click(); });
let pendiente = '';
$('magicSaveButton').addEventListener('click', () => { pendiente = $('magicWord').value; }, true);
$('magicSaveButton').addEventListener('click', () => {
  if (desdeLienzo && pendiente.trim() && !$('magicWord').value) { desdeLienzo = false; $('magicWord').blur(); openFreshCanvas(); }
});
const baseNavigate = navigate;
navigate = view => { if (view !== 'settings') ocultar(true); baseNavigate(view); };
ocultar(true);

/* Opciones */
magicCard.insertAdjacentHTML('beforeend', `
<div class="setting-row"><label for="optModo">Aparición</label><select id="optModo" class="text-input"><option value="rapida">En pocos segundos</option><option value="trazos">Poco a poco, como trazos</option></select></div>
<div class="setting-row"><label for="optEspera">Espera antes de aparecer (s)</label><input id="optEspera" class="text-input" type="number" min="0" max="30"></div>
<div class="setting-row"><label for="optDura">Duración de la aparición (s)</label><input id="optDura" class="text-input" type="number" min="1" max="60"></div>
<div class="setting-row"><label for="optIdioma">Idioma de voz</label><select id="optIdioma" class="text-input"><option value="es-CO">Español (Colombia)</option><option value="es-ES">Español (España)</option><option value="es-MX">Español (México)</option><option value="en-US">English</option></select></div>
<div class="setting-row"><label for="optVentana">Tiempo para corregir (s)</label><input id="optVentana" class="text-input" type="number" min="0" max="120"></div>
<p>Puedes añadir variantes separadas por comas: <b>corazón, un corazón rojo</b>.</p>
<p>Sin voz: con la escucha activa, toca dos veces una de las 9 zonas del lienzo (de izquierda a derecha y de arriba abajo) para mostrar la palabra 1 a 9 de la lista.</p>`);
const opts = () => ({ modo: 'rapida', espera: 2, dura: 2, ventana: 20, idioma: 'es-CO', ...settings() });
[['optModo', 'modo'], ['optEspera', 'espera'], ['optDura', 'dura'], ['optVentana', 'ventana'], ['optIdioma', 'idioma']].forEach(([id, k]) => {
  $(id).value = opts()[k];
  $(id).addEventListener('change', e => setJSON(KEYS.settings, { ...settings(), [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value }));
});

/* Aparición */
let revelando = false, turno = 0, actual = null, cierre = null;
const pausa = ms => new Promise(r => setTimeout(r, ms));
function celdas(c) {
  const s = Math.max(6, Math.round(c.width / 90)), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, out = [];
  for (let y = 0; y < c.height; y += s) for (let x = 0; x < c.width; x += s) {
    let hay = false;
    for (let j = y; !hay && j < Math.min(y + s, c.height); j += 2) for (let i = x; i < Math.min(x + s, c.width); i += 2) if (d[(j * c.width + i) * 4 + 3] > 20) { hay = true; break; }
    if (hay) out.push({ x, y });
  }
  /* recorrido por vecino más cercano, imita una mano */
  for (let i = 1; i < out.length; i++) {
    let best = i, dist = Infinity;
    for (let j = i; j < out.length; j++) { const q = (out[j].x - out[i - 1].x) ** 2 + (out[j].y - out[i - 1].y) ** 2; if (q < dist) { dist = q; best = j; } }
    [out[i], out[best]] = [out[best], out[i]];
  }
  return { s, out };
}
async function revelar(dataUrl, mio) {
  revelando = true;
  const vigente = () => mio === turno && state.view === 'canvas';
  try {
    const o = opts();
    await pausa(o.espera * 1000);
    const img = new Image(); img.src = await adaptImageToMode(dataUrl); await img.decode();
    if (!vigente()) return;
    clearCanvas(false);
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
    const k = Math.min(c.width / img.width, c.height / img.height) * .84;
    c.getContext('2d').drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
    const plan = o.modo === 'trazos' ? celdas(c) : null;
    const inicio = performance.now(); let hechas = 0;
    await new Promise(fin => requestAnimationFrame(function paso(now) {
      if (!vigente()) return fin();
      const t = Math.min(1, Math.max(0, now - inicio) / (Math.max(1, o.dura) * 1000));
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (plan) for (; hechas < Math.ceil(plan.out.length * t); hechas++) { const { x, y } = plan.out[hechas]; ctx.drawImage(c, x, y, plan.s, plan.s, x, y, plan.s, plan.s); }
      else { ctx.fillStyle = state.bgColor; ctx.fillRect(0, 0, c.width, c.height); ctx.globalAlpha = t; ctx.drawImage(c, 0, 0); }
      ctx.restore();
      t < 1 ? requestAnimationFrame(paso) : fin();
    }));
    if (vigente()) pushHistory();
  } finally { if (mio === turno) revelando = false; }
}
triggerMagic = word => {
  const image = getJSON(KEYS.magic, {})[word];
  if (!image || !state.listening || word === actual) return;
  actual = word;
  revelar(image, ++turno); /* la última palabra gana */
  clearTimeout(cierre);
  const ventana = opts().ventana;
  if (ventana > 0) cierre = setTimeout(stopListening, (opts().espera + opts().dura + ventana) * 1000);
  else stopListening();
};

/* Voz */
function casi(a, b) { /* difieren como máximo en una letra */
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return [[1, 1], [1, 0], [0, 1]].some(([x, y]) => a.slice(i + x) === b.slice(i + y));
}
function aproximada(frase) { /* para ruido: solo palabras largas y sin ambigüedad */
  const dichas = normalize(frase).split(/[^\p{L}\p{N}]+/u).reverse();
  const keys = Object.keys(getJSON(KEYS.magic, {}));
  for (const d of dichas) {
    const hit = keys.filter(k => k.split(',').some(v => { const w = normalize(v); return w.length >= 5 && casi(d, w); }));
    if (hit.length === 1) return hit[0];
  }
}
let candado = null;
function buscar(frases) {
  const words = Object.keys(getJSON(KEYS.magic, {}));
  for (const frase of frases) { /* primero la alternativa más probable */
    const texto = ' ' + normalize(frase).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
    let mejor = null, peso = -1;
    for (const key of words) for (const v of key.split(',')) {
      const w = normalize(v).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (!w) continue;
      const pos = Math.max(...['', 's', 'es'].map(p => texto.lastIndexOf(` ${w}${p} `)));
      if (pos >= 0 && pos * 1000 + w.length > peso) { mejor = key; peso = pos * 1000 + w.length; }
    }
    if (mejor) return mejor;
  }
}
startListening = () => {
  actual = null; clearTimeout(cierre);
  state.listening = true; state.voicePaused = false;
  $('pauseButton').classList.remove('hidden'); $('saveButton').classList.add('listening');
  navigator.vibrate?.(30);
  navigator.wakeLock?.request('screen').then(l => { if (state.listening) candado = l; else l.release(); }).catch(() => {});
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return; /* queda el modo táctil */
  const r = state.recognition = new R();
  Object.assign(r, { lang: opts().idioma, continuous: true, interimResults: true, maxAlternatives: 5 });
  r.onresult = e => {
    let elegida;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (!res.isFinal && res[0].confidence < .8 && !(res.stability > .8)) continue;
      const frases = Array.from(res, a => a.transcript);
      elegida = buscar(frases) || (res.isFinal && aproximada(frases[0])) || elegida;
    }
    if (elegida) triggerMagic(elegida);
  };
  r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'network', 'audio-capture'].includes(e.error)) { r.onend = null; navigator.vibrate?.([80, 80, 80]); } };
  r.onend = () => setTimeout(() => { if (state.listening && state.recognition === r) try { r.start(); } catch {} }, 100);
  try { r.start(); } catch {}
};
const baseStop = stopListening;
stopListening = () => { clearTimeout(cierre); baseStop(); candado?.release(); candado = null; };
let ultimo = { zona: -1, t: 0 };
canvas.addEventListener('pointerdown', e => {
  if (!state.listening || !e.isPrimary) return;
  const p = pointerPosition(e), r = canvas.getBoundingClientRect();
  const zona = Math.min(2, Math.floor(p.y / r.height * 3)) * 3 + Math.min(2, Math.floor(p.x / r.width * 3));
  if (zona === ultimo.zona && e.timeStamp - ultimo.t < 500) { const key = Object.keys(getJSON(KEYS.magic, {}))[zona]; if (key) triggerMagic(key); }
  ultimo = { zona, t: e.timeStamp };
});

loadDB().catch(() => { db = null; }).finally(init);
