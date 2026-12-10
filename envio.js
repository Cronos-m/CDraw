'use strict';
/* Envía el lienzo al receptor emparejado (Firebase Realtime Database) */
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
  let espera, ocupado = false, pendiente = false;
  const codigo = () => settings().codigo || '';
  const estado = t => { $('estadoEnvio').textContent = t; };
  async function enviar() {
    if (!codigo()) return;
    if (!state.history.length) return estado('Código guardado: abre un dibujo');
    if (ocupado) { pendiente = true; return; }
    ocupado = true;
    const c = document.createElement('canvas'), k = Math.min(1, 900 / Math.max(canvas.width, canvas.height));
    c.width = canvas.width * k; c.height = canvas.height * k;
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    let dato, q = .8;
    do { dato = equipo + '|' + c.toDataURL('image/jpeg', q); q -= .2; } while (dato.length >= 300000 && q > .1);
    try {
      const r = await fetch('https://dupdraw-default-rtdb.firebaseio.com/salas/' + codigo() + '.json', { method: 'PUT', body: JSON.stringify(dato) });
      estado(r.ok ? 'Enviado' : 'Firebase rechazó el envío (' + r.status + '): revisa las reglas');
    } catch { estado('Sin internet'); }
    ocupado = false;
    if (pendiente) { pendiente = false; enviar(); }
  }
  const programar = () => { clearTimeout(espera); espera = setTimeout(enviar, 150); };
  $('optCodigo').value = codigo();
  $('optCodigo').addEventListener('change', e => {
    e.target.value = e.target.value.trim().toUpperCase();
    setJSON(KEYS.settings, { ...settings(), codigo: e.target.value });
    estado(''); enviar();
  });
  const basePush = pushHistory, baseRestore = restoreHistory;
  pushHistory = () => { basePush(); programar(); };
  restoreHistory = i => { baseRestore(i); programar(); };
})();
