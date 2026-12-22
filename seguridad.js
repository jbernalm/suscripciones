'use strict';
/* Seguridad: pantalla de bloqueo (PIN, frase y huella), asistente para activar el cifrado y ajustes de seguridad.
   Usa Cripto, Huella y Almacen. Las funciones de interfaz (dialogo, toast, ir…) vienen de app.js. */

const Seguridad = (() => {
  const K_FRASE = PREFIJO + 'cripto-frase', K_PIN = PREFIJO + 'cripto-pin', K_HUELLA = PREFIJO + 'cripto-huella';
  const K_FALLOS = PREFIJO + 'pin-fallos', K_POSPUESTO = PREFIJO + 'cripto-pospuesto';
  const MAX_FALLOS_PIN = 5, BLOQUEO_MS = 5 * 60 * 1000;
  const leerJ = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const ponerJ = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const cifrado = () => !!leerJ(K_FRASE);
  const sobreFrase = () => leerJ(K_FRASE);
  const hayHuella = () => !!leerJ(K_HUELLA);

  /* Copia no extraíble de la clave de datos (la de uso) */
  async function noExtraible(dek) {
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', dek));
    const k = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    raw.fill(0);
    return k;
  }
  const pinValido = p => /^\d{6}$/.test(p);
  const fraseValida = f => String(f || '').trim().length >= 16;
  const palabras = f => String(f || '').trim().split(/\s+/).filter(Boolean).length;

  /* ---------- Pantalla de bloqueo ---------- */
  let modo = 'pin', pin = '', primerPin = '', dekPendiente = null, resolver = null, ocupado = false;
  const el = () => document.getElementById('bloqueo');

  function pedirDesbloqueo() {
    return new Promise(res => {
      resolver = res;
      document.body.classList.add('bloqueado');
      el().hidden = false;
      modo = leerJ(K_PIN) ? 'pin' : 'frase';
      pintar(modo === 'frase' ? 'Escribe tu frase de cifrado para elegir un PIN nuevo.' : '');
      if (modo === 'pin' && hayHuella()) Huella.disponible().then(ok => { if (ok) usarHuella(true); });
    });
  }

  function pintar(mensaje, error) {
    const b = el();
    const titulos = { pin: 'Introduce tu PIN', frase: 'Frase de cifrado', nuevo: 'Elige un PIN nuevo (6 cifras)', repetir: 'Repite el PIN nuevo' };
    const conTeclado = modo !== 'frase';
    b.innerHTML = `<div class="bl-caja">
      <img src="icon-192.png" class="bl-icono" alt="">
      <div class="bl-app">${esc(NOMBRE_APP)}</div>
      <div class="bl-titulo">${titulos[modo]}</div>
      ${conTeclado ? `<div class="bl-puntos">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < pin.length ? 'lleno' : ''}"></i>`).join('')}</div>` : ''}
      <div class="bl-msg ${error ? 'mal' : ''}" id="bl-msg">${esc(mensaje || '')}</div>
      ${conTeclado ? `<div class="bl-teclado">${['1', '2', '3', '4', '5', '6', '7', '8', '9', modo === 'pin' && hayHuella() ? 'huella' : '', '0', 'borrar']
        .map(t => t === '' ? '<span></span>' : t === 'borrar' ? `<button data-t="borrar" aria-label="Borrar">${ico('backspace')}</button>`
          : t === 'huella' ? `<button data-t="huella" aria-label="Usar huella" class="bl-huella">${ico('fingerprint-simple')}</button>`
          : `<button data-t="${t}">${t}</button>`).join('')}</div>`
        : `<form class="bl-frase" id="bl-form"><input type="password" id="bl-frase-in" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Tu frase de cifrado"><button class="btn prim" type="submit">Abrir</button></form>`}
      ${modo === 'pin' ? '<button class="bl-enlace" id="bl-olvide">¿Olvidaste el PIN?</button>' : ''}
      ${modo === 'frase' && leerJ(K_PIN) ? '<button class="bl-enlace" id="bl-volver">Usar el PIN</button>' : ''}
    </div>`;
    b.querySelectorAll('.bl-teclado button').forEach(x => x.onclick = () => tecla(x.dataset.t));
    const o = b.querySelector('#bl-olvide'); if (o) o.onclick = () => { modo = 'frase'; pin = ''; pintar('Con la frase puedes elegir un PIN nuevo.'); };
    const v = b.querySelector('#bl-volver'); if (v) v.onclick = () => { modo = 'pin'; pin = ''; pintar(''); };
    const f = b.querySelector('#bl-form');
    if (f) { f.onsubmit = e => { e.preventDefault(); conFrase(b.querySelector('#bl-frase-in').value); }; setTimeout(() => b.querySelector('#bl-frase-in').focus(), 50); }
  }
  function msg(t, error) { const m = document.getElementById('bl-msg'); if (m) { m.textContent = t; m.classList.toggle('mal', !!error); } }

  function tecla(t) {
    if (ocupado) return;
    if (t === 'huella') { usarHuella(false); return; }
    if (t === 'borrar') pin = pin.slice(0, -1);
    else if (pin.length < 6) pin += t;
    el().querySelectorAll('.bl-puntos i').forEach((i, n) => i.classList.toggle('lleno', n < pin.length));
    if (pin.length === 6) setTimeout(completo, 80);
  }

  async function completo() {
    const p = pin; pin = '';
    if (modo === 'pin') {
      ocupado = true; pintar('Abriendo…');
      try {
        const dek = await Cripto.abrir(leerJ(K_PIN), p, false);
        localStorage.removeItem(K_FALLOS);
        terminar(dek);
      } catch (e) {
        const fallos = Number(localStorage.getItem(K_FALLOS) || 0) + 1;
        if (fallos >= MAX_FALLOS_PIN) {
          localStorage.removeItem(K_PIN); localStorage.removeItem(K_FALLOS);
          modo = 'frase';
          pintar('Demasiados intentos. Escribe tu frase de cifrado y elige un PIN nuevo.', true);
        } else {
          localStorage.setItem(K_FALLOS, String(fallos));
          const q = MAX_FALLOS_PIN - fallos;
          pintar('PIN incorrecto. ' + (q === 1 ? 'Te queda 1 intento.' : 'Te quedan ' + q + ' intentos.'), true);
          el().querySelector('.bl-puntos').classList.add('agitar');
        }
      } finally { ocupado = false; }
    } else if (modo === 'nuevo') {
      primerPin = p; modo = 'repetir'; pintar('');
    } else if (modo === 'repetir') {
      if (p !== primerPin) { modo = 'nuevo'; primerPin = ''; pintar('Los dos PIN no coinciden. Vuelve a empezar.', true); return; }
      ocupado = true; pintar('Guardando…');
      try {
        ponerJ(K_PIN, await Cripto.sobre(dekPendiente, p));
        localStorage.removeItem(K_FALLOS);
        const dek = await noExtraible(dekPendiente);
        dekPendiente = null;
        terminar(dek);
      } finally { ocupado = false; }
    }
  }

  async function conFrase(frase) {
    if (ocupado || !frase) return;
    ocupado = true; msg('Abriendo…');
    try {
      dekPendiente = await Cripto.abrir(sobreFrase(), frase, true);
      modo = 'nuevo'; pin = '';
      pintar('Frase correcta.');
    } catch (e) {
      msg('La frase no es correcta.', true);
    } finally { ocupado = false; }
  }

  async function usarHuella(automatica) {
    if (ocupado) return;
    ocupado = true;
    if (!automatica) msg('Pon el dedo en el lector…');
    try {
      const dek = await Huella.abrir(leerJ(K_HUELLA));
      terminar(dek);
    } catch (e) {
      // los fallos de huella no cuentan para el PIN
      if (!automatica || e.name !== 'NotAllowedError') msg('No se ha podido usar la huella. Usa el PIN. Si borraste la llave, vuelve a activarla en Ajustes → Seguridad.', true);
    } finally { ocupado = false; }
  }

  function terminar(dek) {
    Almacen.dek = dek;
    el().hidden = true; el().innerHTML = '';
    document.body.classList.remove('bloqueado');
    const r = resolver; resolver = null;
    if (r) r();
  }

  /* Bloqueo tras 5 minutos fuera de la app: se recarga (borra de memoria la clave y los datos) */
  function vigilarBloqueo() {
    let ocultoDesde = 0;
    document.addEventListener('visibilitychange', () => {
      if (!cifrado()) return;
      if (document.visibilityState === 'hidden') ocultoDesde = Date.now();
      else if (ocultoDesde && Date.now() - ocultoDesde > BLOQUEO_MS) location.reload();
    });
  }
  async function bloquearAhora() { await Almacen.esperar(); location.reload(); }

  /* ---------- Activar el cifrado ---------- */
  /* Pone en marcha el cifrado con una clave de datos ya abierta y extraíble */
  async function instalar(dekExt, sobreF, nuevoPin) {
    ponerJ(K_FRASE, sobreF);
    ponerJ(K_PIN, await Cripto.sobre(dekExt, nuevoPin));
    localStorage.removeItem(K_FALLOS); localStorage.removeItem(K_POSPUESTO);
    Almacen.dek = await noExtraible(dekExt);
    guardarTodo(); // vuelve a escribir todo, ya cifrado
    await Almacen.esperar();
  }

  /* Pantalla del asistente */
  async function renderActivar() {
    const p = document.getElementById('p-cifrado');
    document.getElementById('titulo').textContent = 'Cifrado y PIN';
    if (cifrado()) { p.innerHTML = '<div class="tarjeta"><p>El cifrado ya está activado.</p></div>'; return; }
    p.innerHTML = '<div class="tarjeta"><p class="suave">Comprobando la hoja…</p></div>';
    let sobreHoja = null, errorHoja = '';
    if (A.url) {
      try { sobreHoja = await Sync.leerCripto(contexto()); } catch (e) { errorHoja = mensajeError(e); }
    }
    const unirse = !!sobreHoja;
    p.innerHTML = `
      <div class="tarjeta aviso-cripto">
        <h2>Antes de empezar</h2>
        <p><b>Si olvidas la frase de cifrado, nadie podrá recuperar tus datos</b>: ni tú, ni Google, ni nadie. Guárdala en un gestor de contraseñas o en un papel en casa.</p>
        <p class="peq suave" style="margin-bottom:0">Con el cifrado activado, la hoja de Google solo guarda datos cifrados, y los datos de este móvil también se cifran. Para abrir la app se pide un PIN de 6 cifras (o la huella, si la activas después).</p>
      </div>
      ${errorHoja ? `<div class="tarjeta"><p class="mal" style="margin:0">No se puede comprobar la hoja: ${esc(errorHoja)}. Arregla la copia en Drive (Ajustes) o quita la URL antes de activar el cifrado.</p></div>` : `
      <div class="tarjeta">
        <h2>${unirse ? 'Frase de cifrado de tu hoja' : 'Elige una frase de cifrado'}</h2>
        ${unirse ? '<p class="peq">Tu hoja de Google ya está cifrada desde otro móvil. Escribe la misma frase.</p>'
          : '<p class="peq">Mínimo 16 caracteres. Mejor 4 palabras o más que no tengan que ver entre sí (por ejemplo: «tortuga lámpara otoño violín»). No uses la clave del script.</p>'}
        <div class="campo"><label for="c-frase">Frase</label><input type="password" id="c-frase" autocomplete="new-password" autocapitalize="off" spellcheck="false"></div>
        ${unirse ? '' : '<div class="campo"><label for="c-frase2">Repite la frase</label><input type="password" id="c-frase2" autocomplete="new-password" autocapitalize="off" spellcheck="false"></div><p class="peq suave" id="c-fuerza"></p>'}
      </div>
      <div class="tarjeta">
        <h2>PIN de este móvil</h2>
        <p class="peq">6 cifras. Se pide al abrir la app y tras 5 minutos fuera de ella. Si lo olvidas, se recupera con la frase.</p>
        <div class="dos">
          <div class="campo"><label for="c-pin">PIN</label><input type="password" id="c-pin" inputmode="numeric" maxlength="6" autocomplete="off"></div>
          <div class="campo"><label for="c-pin2">Repite el PIN</label><input type="password" id="c-pin2" inputmode="numeric" maxlength="6" autocomplete="off"></div>
        </div>
      </div>
      <div class="tarjeta">
        <label class="opcion" style="border:0"><span>Entiendo que si olvido la frase no se pueden recuperar los datos</span><input type="checkbox" id="c-entiendo" style="width:24px;height:24px"></label>
        <button class="btn prim ancho" id="c-activar">Activar el cifrado</button>
        <p class="peq" id="c-estado"></p>
      </div>`}`;
    if (errorHoja) return;
    const fz = document.getElementById('c-fuerza');
    if (fz) document.getElementById('c-frase').oninput = e => {
      const f = e.target.value.trim();
      fz.textContent = !f ? '' : f.length < 16 ? 'Demasiado corta (' + f.length + ' de 16 caracteres).' : palabras(f) >= 4 ? 'Bien: ' + palabras(f) + ' palabras.' : 'Válida, pero mejor con 4 palabras o más.';
    };
    document.getElementById('c-activar').onclick = async () => {
      const est = document.getElementById('c-estado');
      const v = id => (document.getElementById(id) || {}).value || '';
      const frase = v('c-frase').trim();
      const error = (!unirse && !fraseValida(frase)) ? 'La frase tiene que tener al menos 16 caracteres.'
        : (!unirse && frase !== v('c-frase2').trim()) ? 'Las dos frases no coinciden.'
        : !frase ? 'Escribe la frase.'
        : !pinValido(v('c-pin')) ? 'El PIN tiene que tener 6 cifras.'
        : v('c-pin') !== v('c-pin2') ? 'Los dos PIN no coinciden.'
        : !document.getElementById('c-entiendo').checked ? 'Marca la casilla para confirmar que lo entiendes.' : '';
      if (error) { est.innerHTML = `<span class="mal">${esc(error)}</span>`; return; }
      const boton = document.getElementById('c-activar'); boton.disabled = true;
      try {
        let dekExt, sobreF;
        est.textContent = 'Preparando las claves…';
        if (unirse) {
          sobreF = sobreHoja;
          try { dekExt = await Cripto.abrir(sobreF, frase, true); } catch (e) { throw new Error('La frase no es la de tu hoja.'); }
        } else {
          dekExt = await Cripto.nuevaDek();
          sobreF = await Cripto.sobre(dekExt, frase);
        }
        est.textContent = 'Cifrando los datos de este móvil…';
        await instalar(dekExt, sobreF, v('c-pin'));
        let resumen = 'Los datos de este móvil están cifrados.';
        if (A.url) {
          if (!unirse) {
            est.textContent = 'Guardando la frase cifrada en la hoja…';
            await Sync.guardarCripto(contexto(), sobreF, false);
          }
          A.criptoUrl = A.url; guardarAjustes();
          if (unirse && !subs().length) {
            est.textContent = 'Trayendo los datos de la hoja…';
            await restaurarDe(await Sync.leer(contexto(), Almacen.dek));
            resumen = 'Se han traído y descifrado los datos de la hoja.';
          } else {
            est.textContent = 'Enviando todo cifrado a la hoja…';
            Object.keys(D.subs).forEach(id => Sync.marcar(id)); Sync.marcarListas();
            await Sync.enviar(contexto(), { todo: true });
            const r = await Sync.leer(contexto(), Almacen.dek);
            if (!unirse && Object.keys(r.subs).length !== subs().length) throw new Error('La comprobación de la hoja no coincide: revisa la copia en Drive.');
            resumen = 'La hoja tiene ' + Object.keys(r.subs).length + ' suscripciones cifradas, y se ha comprobado que se pueden abrir.';
          }
        }
        pintarNube();
        p.innerHTML = `<div class="tarjeta"><h2>Cifrado activado</h2><p>${esc(resumen)}</p>
          ${A.url ? `<p><b>Recomendado:</b> si esta hoja tuvo antes datos sin cifrar (versión 4 o anterior), Google guarda versiones antiguas en su historial. Lo más seguro es:</p>
          <ol class="peq"><li>Crear una hoja nueva con el <code>Codigo.gs</code> nuevo y poner su URL aquí (al cambiar la URL, la app lo envía todo cifrado).</li>
          <li>Borrar la hoja antigua y vaciar la papelera de Drive.</li>
          <li>En el script antiguo: Implementar → Gestionar implementaciones → Archivar.</li></ol>` : ''}
          <p class="peq suave">Puedes activar el desbloqueo con huella en Ajustes → Seguridad.</p>
          <button class="btn prim ancho" id="c-fin">Hecho</button></div>`;
        document.getElementById('c-fin').onclick = () => atras();
      } catch (e) {
        est.innerHTML = `<span class="mal">✖ ${esc(mensajeError(e))}</span>`;
        boton.disabled = false;
      }
    };
  }

  /* Recordatorio una vez tras actualizar */
  async function ofrecerActivar() {
    if (cifrado() || localStorage.getItem(K_POSPUESTO)) return;
    const r = await dialogo({
      titulo: 'Protege tus suscripciones',
      texto: 'Nuevo: puedes cifrar los datos de este móvil y de la hoja de Google con una frase que solo sabes tú, y abrir la app con un PIN o la huella.',
      columna: true,
      botones: [{ id: 'ok', txt: 'Activar ahora', clase: 'prim' }, { id: 'cancelar', txt: 'Más tarde (lo tienes en Ajustes)' }],
    });
    if (r.boton === 'ok') ir('cifrado', {});
    else localStorage.setItem(K_POSPUESTO, '1');
  }

  /* ---------- Ajustes → Seguridad ---------- */
  function tarjetaAjustes() {
    if (!cifrado()) return `<div class="tarjeta"><h2>Seguridad</h2>
      <p style="margin-top:0"><b>Sin cifrar.</b> Cualquiera con acceso a este móvil o a la hoja de Google puede leer tus datos.</p>
      <button class="btn prim ancho" id="s-activar">${ico('shield-check')}Activar cifrado y PIN</button></div>`;
    return `<div class="tarjeta"><h2>Seguridad</h2>
      <p style="margin-top:0;display:flex;gap:8px;align-items:center">${ico('shield-check', 'oi')}<span><b>Cifrado activado.</b> La hoja y este móvil solo guardan datos cifrados.</span></p>
      <button class="opcion" id="s-pin"><span>${ico('lock-simple', 'oi')}Cambiar el PIN</span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="s-frase"><span>${ico('key', 'oi')}Cambiar la frase de cifrado</span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <div class="opcion" id="s-huella-fila" hidden><span>${ico('fingerprint-simple', 'oi')}Desbloquear con huella</span>${interruptor('s-huella', hayHuella())}</div>
      <button class="opcion" id="s-bloquear"><span>${ico('lock-simple', 'oi')}Bloquear ahora</span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <p class="peq suave" style="margin-bottom:0">Si olvidas el PIN, se recupera con la frase. <b>Si olvidas la frase, nadie puede recuperar los datos.</b> La app se bloquea sola tras 5 minutos fuera de ella.</p></div>`;
  }
  function enlazarAjustes() {
    const a = document.getElementById('s-activar');
    if (a) { a.onclick = () => ir('cifrado', {}); return; }
    document.getElementById('s-pin').onclick = cambiarPin;
    document.getElementById('s-frase').onclick = cambiarFrase;
    document.getElementById('s-bloquear').onclick = bloquearAhora;
    const chk = document.getElementById('s-huella');
    Huella.disponible().then(ok => { if (ok || hayHuella()) document.getElementById('s-huella-fila').hidden = false; });
    chk.onchange = async () => {
      if (!chk.checked) { localStorage.removeItem(K_HUELLA); toast('Huella desactivada. La llave sigue en el Gestor de contraseñas de Google, puedes borrarla allí.', 4500); return; }
      chk.checked = false;
      const r = await dialogo({
        titulo: 'Desbloquear con huella', texto: 'Escribe tu PIN para activarla. El PIN seguirá sirviendo si la huella falla.',
        html: '<div class="dlg-campo"><label>PIN</label><input type="password" name="pin" inputmode="numeric" maxlength="6" autocomplete="off" required></div>',
        botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Continuar', clase: 'prim' }],
      });
      if (r.boton !== 'ok') return;
      try {
        let dekExt;
        try { dekExt = await Cripto.abrir(leerJ(K_PIN), r.datos.pin, true); } catch (e) { toast('PIN incorrecto'); return; }
        ponerJ(K_HUELLA, await Huella.registrar(dekExt));
        chk.checked = true;
        toast('Huella activada');
      } catch (e) {
        toast(e.message === 'sin-prf' ? 'Este móvil o su gestor de contraseñas no permite desbloquear con huella.' : 'No se ha podido activar la huella.', 4500);
      }
    };
  }

  async function cambiarPin() {
    const r = await dialogo({
      titulo: 'Cambiar el PIN',
      html: ['actual', 'nuevo', 'nuevo2'].map((n, i) => `<div class="dlg-campo"><label>${['PIN actual', 'PIN nuevo (6 cifras)', 'Repite el PIN nuevo'][i]}</label><input type="password" name="${n}" inputmode="numeric" maxlength="6" autocomplete="off" required></div>`).join(''),
      botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Cambiar', clase: 'prim' }],
      validar: d => !pinValido(d.nuevo) ? 'El PIN nuevo tiene que tener 6 cifras.' : d.nuevo !== d.nuevo2 ? 'Los PIN nuevos no coinciden.' : '',
    });
    if (r.boton !== 'ok') return;
    let dekExt;
    try { dekExt = await Cripto.abrir(leerJ(K_PIN), r.datos.actual, true); } catch (e) { toast('El PIN actual no es correcto'); return; }
    ponerJ(K_PIN, await Cripto.sobre(dekExt, r.datos.nuevo));
    toast('PIN cambiado');
  }

  async function cambiarFrase() {
    const r = await dialogo({
      titulo: 'Cambiar la frase de cifrado',
      texto: 'Los datos no se vuelven a cifrar: solo cambia la frase que los abre. En los demás móviles seguirá funcionando el PIN; para restaurar en uno nuevo hará falta la frase nueva.',
      html: ['actual', 'nueva', 'nueva2'].map((n, i) => `<div class="dlg-campo"><label>${['Frase actual', 'Frase nueva (mínimo 16 caracteres)', 'Repite la frase nueva'][i]}</label><input type="password" name="${n}" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>`).join(''),
      botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Cambiar', clase: 'prim' }],
      validar: d => !fraseValida(d.nueva) ? 'La frase nueva tiene que tener al menos 16 caracteres.' : d.nueva.trim() !== d.nueva2.trim() ? 'Las frases nuevas no coinciden.' : '',
    });
    if (r.boton !== 'ok') return;
    let dekExt;
    try { dekExt = await Cripto.abrir(sobreFrase(), r.datos.actual.trim(), true); } catch (e) { toast('La frase actual no es correcta'); return; }
    const nuevo = await Cripto.sobre(dekExt, r.datos.nueva.trim());
    if (A.url) {
      try { await Sync.guardarCripto(contexto(), nuevo, true); }
      catch (e) { toast('✖ No se ha podido guardar en la hoja (' + mensajeError(e) + '). La frase no ha cambiado.', 5000); return; }
    }
    ponerJ(K_FRASE, nuevo);
    toast('Frase cambiada');
  }

  /* Móvil sin cifrar y hoja cifrada (móvil nuevo o reinstalación): frase de la hoja y PIN nuevo */
  async function unirseConFrase(sobreHoja) {
    for (;;) {
      const r = await dialogo({
        titulo: 'Tu hoja está cifrada',
        texto: 'Escribe tu frase de cifrado y elige un PIN para este móvil.',
        html: `<div class="dlg-campo"><label>Frase de cifrado</label><input type="password" name="frase" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>
          <div class="dlg-campo"><label>PIN nuevo (6 cifras)</label><input type="password" name="pin" inputmode="numeric" maxlength="6" autocomplete="off" required></div>
          <div class="dlg-campo"><label>Repite el PIN</label><input type="password" name="pin2" inputmode="numeric" maxlength="6" autocomplete="off" required></div>`,
        botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Abrir', clase: 'prim' }],
        validar: d => !pinValido(d.pin) ? 'El PIN tiene que tener 6 cifras.' : d.pin !== d.pin2 ? 'Los PIN no coinciden.' : '',
      });
      if (r.boton !== 'ok') return false;
      toast('Abriendo…', 3000);
      let dekExt;
      try { dekExt = await Cripto.abrir(sobreHoja, r.datos.frase.trim(), true); }
      catch (e) { toast('La frase no es correcta. No se ha borrado nada.', 3500); continue; }
      await instalar(dekExt, sobreHoja, r.datos.pin);
      A.criptoUrl = A.url; guardarAjustes();
      return true;
    }
  }

  /* Antes de enviar con cifrado: la hoja tiene que tener nuestra frase (sube el sobre la primera vez) */
  async function asegurarHoja() {
    if (!cifrado() || !A.url || A.criptoUrl === A.url) return;
    const s = await Sync.leerCripto(contexto());
    const mio = sobreFrase();
    if (!s) await Sync.guardarCripto(contexto(), mio, false);
    else if (s.sal !== mio.sal || s.dek !== mio.dek) {
      // ¿Misma clave de datos con otra frase (cambiada en otro móvil)? No se puede saber sin la frase: se para
      throw new Error('La hoja tiene otra frase de cifrado. Restaura desde Drive con esa frase o usa una hoja nueva');
    }
    A.criptoUrl = A.url; guardarAjustes();
  }

  return { cifrado, sobreFrase, pedirDesbloqueo, vigilarBloqueo, bloquearAhora, renderActivar, ofrecerActivar, tarjetaAjustes, enlazarAjustes, unirseConFrase, asegurarHoja };
})();
