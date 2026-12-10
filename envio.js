'use strict';
/* Envía el lienzo al receptor emparejado (WebRTC con PeerJS) */
(() => {
  magicCard.insertAdjacentHTML('beforeend', `
  <div class="setting-row"><label for="optCodigo">Enviar a este código</label><input id="optCodigo" class="text-input" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Vacío: no envía"></div>
  <div class="setting-row"><span id="estadoEnvio"></span><a class="small-button" href="receptor.html">Usar este equipo como receptor</a></div>`);
  /* el código va arriba del menú secreto y conecta solo al completarlo */
  const campo = $('optCodigo');
  campo.placeholder = 'Código de 6';
  magicCard.prepend(campo.closest('.setting-row'), $('estadoEnvio').closest('.setting-row'));
  campo.spellcheck = false; campo.setAttribute('autocorrect', 'off');
  campo.addEventListener('input', () => {
    const limpio = campo.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (limpio !== campo.value) campo.value = limpio;
    if (limpio.length === 6) { campo.dispatchEvent(new Event('change')); campo.blur(); }
  });
  let equipo = getRaw('cdraw_equipo');
  if (!equipo) { equipo = Math.random().toString(36).slice(2); setRaw('cdraw_equipo', equipo); }
  let peer, conn, espera, intento = 0;
  const codigo = () => settings().codigo || '';
  const estado = t => { $('estadoEnvio').textContent = t; };
  const enviar = () => {
    if (!conn?.open || !canvas.width) return;
    const c = document.createElement('canvas'), k = Math.min(1, 900 / Math.max(canvas.width, canvas.height));
    c.width = canvas.width * k; c.height = canvas.height * k;
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    conn.send(c.toDataURL('image/jpeg', .8));
  };
  const programar = () => { clearTimeout(espera); espera = setTimeout(enviar, 150); };
  function conectar() {
    if (!codigo() || !window.Peer) return;
    if (!peer || peer.destroyed) { peer = new Peer(); peer.on('open', conectar); peer.on('error', e => {
      if (e.type === 'peer-unavailable') { conn = null; estado('No hay un receptor abierto con ese código'); }
      else estado('Error de conexión: ' + e.type);
    }); return; }
    if (peer.disconnected) return peer.reconnect();
    if (!peer.open || conn?.open || (conn && Date.now() - intento < 20000)) return;
    intento = Date.now();
    estado('Conectando…');
    conn?.close();
    const nueva = conn = peer.connect('cdraw-' + codigo(), { reliable: true, metadata: { equipo } });
    nueva.on('open', () => { estado('Conectado'); programar(); });
    nueva.on('close', () => { if (conn === nueva) { conn = null; estado('Desconectado'); } });
  }
  $('optCodigo').value = codigo();
  $('optCodigo').addEventListener('change', e => {
    e.target.value = e.target.value.trim().toUpperCase();
    if (e.target.value === codigo() && conn?.open) return;
    setJSON(KEYS.settings, { ...settings(), codigo: e.target.value });
    conn?.close(); conn = null; estado(codigo() ? 'Conectando…' : ''); conectar();
  });
  const basePush = pushHistory, baseRestore = restoreHistory;
  pushHistory = () => { basePush(); programar(); };
  restoreHistory = i => { baseRestore(i); programar(); };
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  s.onload = conectar;
  s.onerror = () => estado('No se pudo cargar PeerJS');
  document.head.append(s);
  setInterval(conectar, 4000);
})();
