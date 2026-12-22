'use strict';
/* Suscripciones · pantallas, navegación, editores, estadísticas, ajustes y copia en Drive */

const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clonar = o => JSON.parse(JSON.stringify(o));

/* ---------- Datos ---------- */
const CLAVE_DATOS = PREFIJO + 'datos', CLAVE_AJ = PREFIJO + 'ajustes', CLAVE_NOV = PREFIJO + 'novedades', CLAVE_COLA = PREFIJO + 'cola', CLAVE_TEMA = PREFIJO + 'tema';
let D, A, NOV = [];
const ID_OK = /^[\w-]{1,64}$/;

/* Carga (y descifra, si hace falta) lo guardado en el móvil */
async function cargar() {
  const leer = async k => { try { return await Almacen.leer(k); } catch (e) { console.error(e); return null; } };
  Sync.cargar(await leer(CLAVE_COLA));
  D = (await leer(CLAVE_DATOS)) || {};
  D.subs = D.subs || {};
  limpiarDatos(D);
  if (!D.v || D.v < 5) {
    // v2: columnas nuevas; v5: hoja con datos opacos o cifrados → se reenvía todo
    D.v = 5;
    if (Object.keys(D.subs).length) { Object.keys(D.subs).forEach(id => Sync.marcar(id)); Sync.marcarListas(); }
  }
  A = Object.assign({ diasAviso: 7, url: '', clave: '', auto: true, error: '', ultimoEnvio: 0, criptoUrl: '', ambito: 'todas' }, (await leer(CLAVE_AJ)) || {});
  if (!['todas', 'mias', 'casa'].includes(A.ambito)) A.ambito = 'todas';
  if (A.tema && !localStorage.getItem(CLAVE_TEMA)) localStorage.setItem(CLAVE_TEMA, A.tema);
  delete A.tema;
  const ue = localStorage.getItem(PREFIJO + 'ultimo-envio');
  if (ue) { A.ultimoEnvio = Number(ue) || 0; localStorage.removeItem(PREFIJO + 'ultimo-envio'); }
  NOV = (await leer(CLAVE_NOV)) || [];
  if (!Array.isArray(NOV)) NOV = [];
  guardarTodo(); // con cifrado, cualquier resto en claro se reescribe cifrado
}

/* Deja los datos en un formato seguro: ids, colores, enlaces, fechas y números válidos (vienen de la hoja, de copias o del CSV) */
function limpiarDatos(d) {
  const lista = (l, ini, icono) => {
    const r = (Array.isArray(l) ? l : []).filter(x => x && ID_OK.test(x.id))
      .map(x => Object.assign({ id: x.id, nombre: String(x.nombre || '').slice(0, 60) || 'Sin nombre' }, icono ? { icono: String(x.icono || '📦').slice(0, 8) } : {}));
    return r.length ? r : clonar(ini);
  };
  d.categorias = lista(d.categorias, CATEGORIAS_INICIALES, true);
  d.metodos = lista(d.metodos, METODOS_INICIALES, false);
  const subsOk = {};
  for (const [k, s] of Object.entries(d.subs || {})) {
    if (!s || typeof s !== 'object' || !ID_OK.test(String(s.id)) || k !== s.id) continue;
    s.nombre = String(s.nombre || 'Sin nombre').slice(0, 120);
    ['entidad', 'cuenta', 'notas', 'icono', 'categoria', 'metodo'].forEach(c => { if (s[c] != null) s[c] = String(s[c]).slice(0, c === 'notas' ? 5000 : c === 'icono' ? 8 : 200); });
    if (s.categoria && !ID_OK.test(s.categoria)) s.categoria = 'c-otros';
    if (s.metodo && !ID_OK.test(s.metodo)) s.metodo = '';
    if (!/^#[0-9a-f]{3,8}$/i.test(s.color || '')) s.color = '#475569';
    if (s.url && !/^https?:\/\/[^\s"'<>]+$/i.test(String(s.url))) delete s.url;
    if (!ESTADOS[s.estado]) s.estado = 'activa';
    if (!['semana', 'mes', 'año', 'unico'].includes(s.unidad)) s.unidad = 'mes';
    s.n = Math.max(1, Math.min(60, parseInt(s.n, 10) || 1));
    ['alta', 'proximoCobro', 'finPrueba', 'finAcceso', 'reanuda', 'estadoDesde'].forEach(c => { if (s[c] != null && !F.valida(s[c])) delete s[c]; });
    if (s.ancla != null) s.ancla = Math.max(1, Math.min(31, parseInt(s.ancla, 10) || 1));
    if (s.casa === true) s.casa = true; else delete s.casa;
    s.precios = (Array.isArray(s.precios) ? s.precios : []).filter(p => p && F.valida(p.desde) && isFinite(Number(p.importe))).map(p => ({ desde: p.desde, importe: Number(p.importe) }));
    if (!s.precios.length) s.precios = [{ desde: F.valida(s.alta) ? s.alta : F.hoy(), importe: 0 }];
    s.historial = (Array.isArray(s.historial) ? s.historial : []).filter(h => h && F.valida(h.fecha) && ESTADOS[h.estado])
      .map(h => Object.assign({ fecha: h.fecha, estado: h.estado, t: Number(h.t) || 0 }, h.auto ? { auto: String(h.auto).slice(0, 60) } : {}));
    subsOk[k] = s;
  }
  d.subs = subsOk;
  return d;
}

function guardarDatos() { Almacen.escribir(CLAVE_DATOS, D); }
function guardarAjustes() { Almacen.escribir(CLAVE_AJ, A); }
function guardarTodo() { guardarDatos(); guardarAjustes(); Almacen.escribir(CLAVE_NOV, NOV); Sync.guardarCola(); }
function subs() { return Object.values(D.subs); }
/* Mías / Casa / Todas: las de la casa se pagan con la cuenta compartida */
function hayCasa() { return subs().some(s => s.casa); }
function ambito() { return hayCasa() ? A.ambito : 'todas'; }
function enAmbito(s) { const a = ambito(); return a === 'todas' || (a === 'casa') === !!s.casa; }
function subsAmbito() { return subs().filter(enAmbito); }
function selectorAmbito() {
  if (!hayCasa()) return '';
  const op = [['todas', 'Todas', ''], ['mias', 'Mías', 'user'], ['casa', 'Casa', 'house']];
  return `<div class="segmento" role="tablist" aria-label="Qué suscripciones ver">${op.map(([k, t, i]) => `<button role="tab" aria-selected="${A.ambito === k}" class="${A.ambito === k ? 'activo' : ''}" data-ambito="${k}">${i ? ico(i, 'p') : ''}${t}</button>`).join('')}</div>`;
}
function enlazarAmbito(el, repintar) {
  $$('[data-ambito]', el).forEach(b => b.onclick = () => { A.ambito = b.dataset.ambito; guardarAjustes(); repintar(); });
}
const etqCasa = s => s.casa ? `<span class="etq-casa">${ico('house', 'p')}Casa</span>` : '';
function categoria(id) { return D.categorias.find(c => c.id === id) || { id: '', nombre: 'Sin tipo', icono: '📦' }; }
function metodo(id) { return D.metodos.find(m => m.id === id); }

/* Guarda un cambio de una suscripción y lo deja pendiente de enviar */
function tocar(s) {
  s.mod = Date.now();
  D.subs[s.id] = s;
  guardarDatos();
  Sync.marcar(s.id);
  programarEnvio();
  pintarNube();
}
function tocarListas() {
  guardarDatos();
  Sync.marcarListas();
  programarEnvio();
  pintarNube();
}

function novedades() { return NOV; }
function añadirNovedad(t) { NOV.push(t); NOV = NOV.slice(-20); Almacen.escribir(CLAVE_NOV, NOV); }

/* Pone al día estados programados y próximos cobros */
function ponerAlDia() {
  const hoy = F.hoy();
  for (const s of subs()) {
    const antes = s.estado;
    if (S.actualizar(s, hoy)) {
      if (s.estado !== antes) {
        const txt = { activa: antes === 'prueba' ? 'terminó la prueba y ahora es de pago' : 'se ha reanudado', finalizada: 'ha terminado (fin del acceso)' }[s.estado];
        if (txt) añadirNovedad(s.nombre + ' ' + txt + '.');
      }
      tocar(s);
    }
  }
}

/* ---------- Utilidades de interfaz ---------- */
let toastT;
function toast(txt, ms) {
  const t = $('#toast');
  t.textContent = txt;
  t.classList.add('visible');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('visible'), ms || 2400);
}

/* Colores de la v5 → colores de la gama Casa Nostra (mismo puesto en la lista) */
const COLORES_V5 = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#475569'];
function colorSub(c) { const i = COLORES_V5.indexOf(String(c || '').toLowerCase()); return i >= 0 ? COLORES[i] : (c || COLORES[9]); }
function avatar(s, clase) {
  return `<div class="avatar ${clase || ''}" style="--color-sub:${esc(colorSub(s.color))}">${esc(s.icono || categoria(s.categoria).icono)}</div>`;
}
function insignia(estado) { const e = ESTADOS[estado]; return `<span class="insignia ${e.clase}">${e.nombre}</span>`; }
/* Frecuencias: clave, nombre, orden y color fijo (para filtros y gráficas) */
/* Colores de las frecuencias en la gama Casa Nostra. Las que no tienen color propio se juntan en «Otras» en las gráficas */
const FREC_COLOR = {
  claro: { '1|mes': '#5e6b4e', '1|año': '#a3ae86', '3|mes': '#c58a2a', '6|mes': '#8a6a45', 'unico': '#3d625d', otras: '#c9bfa8' },
  oscuro: { '1|mes': '#86907a', '1|año': '#c9cdb5', '3|mes': '#f0b43c', '6|mes': '#b08a60', 'unico': '#6fa39b', otras: '#5a5f57' },
};
const FREC_ORDEN = ['1|mes', '1|semana', '2|semana', '2|mes', '3|mes', '4|mes', '6|mes', '1|año'];
function frecClave(s) { return s.unidad === 'unico' ? 'unico' : s.n + '|' + s.unidad; }
function frecNombre(clave) { if (clave === 'unico') return 'Puntual'; const [n, u] = clave.split('|'); return P.nombre(Number(n), u); }
function frecPeso(clave) {
  if (clave === 'unico') return 1e6;
  const i = FREC_ORDEN.indexOf(clave);
  if (i >= 0) return i;
  const [n, u] = clave.split('|'); return 100 + Number(n) * ({ semana: 7, mes: 30, 'año': 365 }[u] || 1);
}
function temaOscuro() { return document.documentElement.dataset.tema === 'oscuro'; }
function frecGrupo(clave) { return FREC_COLOR.claro[clave] ? clave : 'otras'; }
function frecColor(clave) { const t = FREC_COLOR[temaOscuro() ? 'oscuro' : 'claro']; return t[frecGrupo(clave)]; }
function frecNombreGrupo(g) { return g === 'otras' ? 'Otras' : frecNombre(g); }
function ordenarFrec(claves) { return claves.slice().sort((x, y) => frecPeso(x) - frecPeso(y)); }

function precioTexto(s) { return euros(S.importe(s)) + ' ' + P.sufijo(s.n, s.unidad); }
function temaActual() { return localStorage.getItem(CLAVE_TEMA) || 'auto'; }
function aplicarTema() {
  const tema = temaActual();
  const oscuro = tema === 'oscuro' || (tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
  $('meta[name="theme-color"]').content = oscuro ? '#121714' : '#ebdcc8';
  if (D && pila.length && ['inicio', 'estadisticas'].includes(actual().p)) mostrar(); // los colores de las gráficas dependen del tema
}

/* ---------- Historial del navegador (botón «atrás» de Android) ---------- */
let ignorarPop = 0, resolverAtras = null, esperaAtras = null, cerradoPorPop = false;
function atrasSilencioso() {
  ignorarPop++;
  esperaAtras = new Promise(r => { resolverAtras = r; setTimeout(r, 400); });
  history.back();
}
async function empujar(estado) {
  if (esperaAtras) { await esperaAtras; esperaAtras = null; }
  history.pushState(estado || { n: Date.now() }, '');
}
window.addEventListener('popstate', () => {
  if (ignorarPop > 0) { ignorarPop--; if (resolverAtras) resolverAtras(); return; }
  const dlg = $('#dlg');
  if (dlg.open) { cerradoPorPop = true; dlg.close(); return; }
  atrasReal();
});

/* ---------- Diálogos ---------- */
let dlgResolver = null, dlgOpciones = null;
async function dialogo(o) {
  if (esperaAtras) { await esperaAtras; esperaAtras = null; }
  return new Promise(res => {
    const dlg = $('#dlg'), f = $('#dlgForm');
    dlgOpciones = o;
    const botones = o.botones || [{ id: 'ok', txt: 'Aceptar', clase: 'prim' }];
    f.innerHTML = (o.titulo ? `<h3>${esc(o.titulo)}</h3>` : '') +
      (o.texto ? `<p>${esc(o.texto)}</p>` : '') + (o.html || '') +
      `<p class="peq dlg-error" style="color:var(--peligro)" hidden></p>` +
      `<div class="dlg-botones ${o.columna ? 'columna-btns' : ''}">` +
      botones.map(b => `<button type="submit" value="${esc(b.id)}" class="btn ${b.clase || ''}" ${b.id === 'cancelar' ? 'formnovalidate' : ''}>${esc(b.txt)}</button>`).join('') +
      `</div>`;
    dlgResolver = res;
    dlg.returnValue = '';
    history.pushState({ dlg: 1 }, '');
    dlg.showModal();
    const primero = f.querySelector('input:not([type=hidden]), select, textarea');
    if (primero && o.foco !== false) setTimeout(() => primero.focus(), 50);
    if (o.alAbrir) o.alAbrir(f);
  });
}
$('#dlgForm').addEventListener('submit', e => {
  const b = e.submitter;
  if (!dlgOpciones || !b || b.value === 'cancelar' || !dlgOpciones.validar) return;
  const err = dlgOpciones.validar(Object.fromEntries(new FormData(e.target)), b.value);
  if (err) {
    e.preventDefault();
    const p = $('.dlg-error', e.target);
    p.textContent = err; p.hidden = false;
  }
});
$('#dlg').addEventListener('close', () => {
  const dlg = $('#dlg'), f = $('#dlgForm');
  const datos = Object.fromEntries(new FormData(f));
  const boton = dlg.returnValue || null;
  const r = dlgResolver;
  dlgResolver = null; dlgOpciones = null;
  if (!cerradoPorPop) atrasSilencioso();
  cerradoPorPop = false;
  if (r) r({ boton: boton === 'cancelar' ? null : boton, datos, form: f });
});
$('#dlg').addEventListener('click', e => { if (e.target === $('#dlg')) $('#dlg').close(); });

function confirmar(titulo, texto, txtOk, peligro) {
  return dialogo({ titulo, texto, botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: txtOk || 'Aceptar', clase: peligro ? 'prim peligro-fondo' : 'prim' }] })
    .then(r => r.boton === 'ok');
}
function campoFecha(nombre, etiqueta, valor, requerido, ayuda) {
  return `<div class="dlg-campo"><label for="dlg-${nombre}">${esc(etiqueta)}</label>
    <input type="date" id="dlg-${nombre}" name="${nombre}" value="${esc(valor || '')}" ${requerido ? 'required' : ''}>
    ${ayuda ? `<p class="peq suave" style="margin-top:4px">${esc(ayuda)}</p>` : ''}</div>`;
}

/* ---------- Navegación ---------- */
const RAICES = ['inicio', 'lista', 'estadisticas', 'ajustes'];
const TITULOS = { cifrado: 'Cifrado y PIN', inicio: 'Suscripciones', lista: 'Mis suscripciones', estadisticas: 'Estadísticas', ajustes: 'Ajustes', ayuda: 'Ayuda' };
const pila = [{ p: 'inicio' }];
const actual = () => pila[pila.length - 1];

function mostrar() {
  const { p, params } = actual();
  $$('.pantalla').forEach(s => { s.hidden = s.id !== 'p-' + p; });
  const raiz = pila.length === 1;
  $('#btnAtras').hidden = raiz;
  document.body.classList.toggle('sin-tabs', !raiz);
  $('#fab').hidden = !(p === 'inicio' || p === 'lista');
  $$('#tabs button').forEach(b => b.classList.toggle('activo', b.dataset.tab === p));
  $('#titulo').textContent = TITULOS[p] || '';
  const render = { inicio: renderInicio, lista: renderLista, ficha: renderFicha, editor: renderEditor, estadisticas: renderEstadisticas, ajustes: renderAjustes, listas: renderListas, ayuda: renderAyuda, cifrado: Seguridad.renderActivar }[p];
  if (render) render(params || {});
  $('#contenido').scrollTop = (actual().scroll || 0);
}
async function ir(p, params) {
  actual().scroll = $('#contenido').scrollTop;
  pila.push({ p, params });
  await empujar();
  mostrar();
}
function reemplazar(p, params) { pila[pila.length - 1] = { p, params }; mostrar(); }
function irTab(p) { pila.length = 0; pila.push({ p }); mostrar(); $('#contenido').scrollTop = 0; }
async function atras() { if (esperaAtras) { await esperaAtras; esperaAtras = null; } history.back(); }

async function atrasReal() {
  if (pila.length <= 1) return;
  if (actual().p === 'editor' && editorSucio()) {
    await empujar();
    const r = await dialogo({
      titulo: '¿Guardar los cambios?', columna: true,
      botones: [{ id: 'guardar', txt: 'Guardar', clase: 'prim' }, { id: 'descartar', txt: 'Descartar cambios', clase: 'peligro' }, { id: 'cancelar', txt: 'Seguir editando' }],
    });
    if (r.boton === 'guardar') guardarEditor();
    else if (r.boton === 'descartar') { ed = null; atras(); }
    return;
  }
  pila.pop();
  mostrar();
}

$('#btnAtras').addEventListener('click', atras);
$$('#tabs button').forEach(b => b.addEventListener('click', () => irTab(b.dataset.tab)));
$('#fab').addEventListener('click', () => ir('editor', {}));

/* ---------- Inicio ---------- */
let iniMes = null; // null = próximos 30 días; 0–11 = mes del año actual
function vacioHtml(icono, html) { return `<div class="vacio"><div class="grande">${ico(icono, 'xg')}</div>${html}</div>`; }
function listaCobros(cobros, hoy) {
  const porDia = {};
  cobros.forEach(c => { porDia[c.fecha] = (porDia[c.fecha] || 0) + c.importe; });
  let h = '', diaAnt = null;
  for (const c of cobros) {
    if (c.fecha !== diaAnt) {
      h += `<div class="dia-cobro ${c.fecha === hoy ? 'hoy' : ''}"><span>${F.conDia(c.fecha, hoy)}</span><span>${euros(porDia[c.fecha])}</span></div>`;
      diaAnt = c.fecha;
    }
    const hecho = c.fecha < hoy;
    h += `<button class="cobro ${hecho ? 'hecho' : ''}" data-id="${c.s.id}">${avatar(c.s)}<span class="nom">${esc(c.s.nombre)}${c.s.estado === 'prueba' && !hecho ? ' <span class="peq e-prueba">(fin de la prueba)</span>' : ''}</span>${hecho ? `<span class="marca" title="Cobrado">${ico('check', 'p')}</span>` : ''}<span class="imp">${euros(c.importe)}</span></button>`;
  }
  return h;
}
function renderInicio() {
  const el = $('#p-inicio');
  const hoy = F.hoy();
  if (subs().length && !subsAmbito().length) {
    el.innerHTML = selectorAmbito() + vacioHtml('house', `<p>No hay suscripciones ${ambito() === 'casa' ? 'de la casa' : 'tuyas'} todavía.</p>`);
    enlazarAmbito(el, renderInicio);
    return;
  }
  const todas = subsAmbito();
  if (!todas.length) {
    el.innerHTML = vacioHtml('receipt', `
      <p><b>Aún no hay suscripciones.</b></p>
      <p class="peq">Añade las que tienes ahora: Netflix, Spotify, el gimnasio, la nube…</p>
      <p><button class="btn prim" id="primera">${ico('plus')}Añadir la primera</button></p>
      <p><button class="btn" id="csvIni">${ico('file-csv')}Importar CSV (Notion)</button><input type="file" id="csvIniArchivo" accept=".csv,text/csv,text/plain" hidden></p>
      ${A.url ? `<p><button class="btn" id="restaurarIni">${ico('cloud-check')}Restaurar desde Drive</button></p>` : ''}`);
    $('#primera').onclick = () => ir('editor', {});
    $('#csvIni').onclick = () => $('#csvIniArchivo').click();
    $('#csvIniArchivo').onchange = importarCSV;
    if (A.url) $('#restaurarIni').onclick = restaurar;
    return;
  }
  const activas = todas.filter(S.pagando);
  const mensual = activas.reduce((t, s) => t + S.mensual(s), 0);
  const cuenta = {};
  todas.forEach(s => { cuenta[s.estado] = (cuenta[s.estado] || 0) + 1; });

  // Avisos
  const avisos = [];
  const lim = F.sumarDias(hoy, A.diasAviso);
  const nov = novedades();
  if (nov.length) avisos.push(`<div class="aviso"><span class="ico">${ico('bell')}</span><div>${nov.map(esc).join('<br>')}<br><button class="btn" id="vistoNov" style="margin-top:8px">${ico('check')}Entendido</button></div></div>`);
  for (const s of todas) {
    if (s.estado === 'prueba' && F.valida(s.finPrueba) && s.finPrueba <= lim)
      avisos.push(aviso(s, 'importante', 'hourglass', `La prueba de <b>${esc(s.nombre)}</b> termina ${F.relativa(s.finPrueba, hoy)} (${F.corta(s.finPrueba)}). Después: ${esc(precioTexto(s))}.`));
    else if (s.estado === 'cancelada' && F.valida(s.finAcceso) && s.finAcceso <= lim)
      avisos.push(aviso(s, '', 'door-open', `<b>${esc(s.nombre)}</b>: el acceso termina ${F.relativa(s.finAcceso, hoy)} (${F.corta(s.finAcceso)}).`));
    else if (s.estado === 'pausada' && F.valida(s.reanuda) && s.reanuda <= lim)
      avisos.push(aviso(s, '', 'play', `<b>${esc(s.nombre)}</b> se reanuda ${F.relativa(s.reanuda, hoy)} y vuelve a cobrar ${esc(precioTexto(s))}.`));
    else if (s.estado === 'puntual' && F.valida(s.alta) && s.alta >= hoy && s.alta <= lim)
      avisos.push(aviso(s, '', 'currency-eur', `Pago puntual de <b>${esc(s.nombre)}</b>: ${euros(S.importe(s))} ${F.relativa(s.alta, hoy)} (${F.corta(s.alta)}).`));
    else if (s.estado === 'activa' && !F.valida(s.proximoCobro))
      avisos.push(aviso(s, '', 'calendar-blank', `<b>${esc(s.nombre)}</b> no tiene fecha de próximo cobro.`));
    else if (s.estado === 'activa' && (s.unidad === 'año' || (s.unidad === 'mes' && s.n >= 3)) && s.proximoCobro <= lim)
      avisos.push(aviso(s, 'importante', 'currency-eur', `Cobro ${P.nombre(s.n, s.unidad).toLowerCase()} de <b>${esc(s.nombre)}</b>: ${euros(S.importe(s))} ${F.relativa(s.proximoCobro, hoy)} (${F.corta(s.proximoCobro)}).`));
  }
  if (A.url && A.error && Sync.pendientes()) avisos.push(`<button class="aviso importante" id="avisoSync"><span class="ico">${ico('cloud-x')}</span><div>No se ha podido enviar la copia a Drive (${esc(A.error)}). Toca para reintentar.</div></button>`);

  // Cobros: próximos 30 días o un mes del año actual
  const año = hoy.slice(0, 4), mesHoy = Number(hoy.slice(5, 7)) - 1;
  let cobros = [], titulo, totales = '', vacio;
  if (iniMes === null) {
    const fin = F.sumarDias(hoy, 30);
    todas.filter(s => ['activa', 'prueba', 'pausada', 'puntual'].includes(s.estado)).forEach(s => { cobros = cobros.concat(S.cobros(s, hoy, fin, hoy)); });
    titulo = 'Próximos 30 días';
    vacio = 'No hay cobros previstos en los próximos 30 días.';
  } else {
    const mm = String(iniMes + 1).padStart(2, '0');
    const ini = año + '-' + mm + '-01', fin = año + '-' + mm + '-' + String(F.diasMes(Number(año), iniMes)).padStart(2, '0');
    todas.forEach(s => { cobros = cobros.concat(S.cobros(s, ini, fin, hoy)); });
    titulo = F.MESES[iniMes][0].toUpperCase() + F.MESES[iniMes].slice(1) + ' de ' + año;
    const pagado = cobros.filter(c => c.fecha < hoy).reduce((t, c) => t + c.importe, 0);
    const previsto = cobros.filter(c => c.fecha >= hoy).reduce((t, c) => t + c.importe, 0);
    const n = cobros.length;
    const kp = (v, t) => `<div><div class="cifra">${v}</div><div class="cifra-et">${t}</div></div>`;
    if (pagado && previsto) totales = kp(euros(pagado), 'cobrado') + kp(euros(previsto), 'previsto');
    else if (previsto) totales = kp(euros(previsto), 'previsto') + kp(n, n === 1 ? 'cobro' : 'cobros');
    else totales = kp(euros(pagado), 'cobrado') + kp(n, n === 1 ? 'cobro' : 'cobros');
    totales = n ? `<div class="totales-mes">${totales}</div>` : '';
    vacio = 'No hay cobros en ' + F.MESES[iniMes] + '.';
  }
  cobros.sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : b.importe - a.importe);
  const total = cobros.reduce((t, c) => t + c.importe, 0);
  const chips = `<button class="chip ${iniMes === null ? 'activo' : ''}" data-mes="">Próximos 30 días</button>` +
    F.MESES_CORTOS.map((m, i) => `<button class="chip ${iniMes === i ? 'activo' : ''} ${i === mesHoy ? 'ahora' : ''}" data-mes="${i}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('');

  let desglose = '';
  if (ambito() === 'todas' && hayCasa()) {
    const m = activas.filter(s => !s.casa).reduce((t, s) => t + S.mensual(s), 0);
    const c = activas.filter(s => s.casa).reduce((t, s) => t + S.mensual(s), 0);
    desglose = `<div class="desglose"><span>${ico('user', 'p')}Mías <b>${euros(m)}</b></span><span>${ico('house', 'p')}Casa <b>${euros(c)}</b></span><span class="suave">al mes</span></div>`;
  }
  const etAmb = { todas: '', mias: ' · mías', casa: ' · cuenta de la casa' }[ambito()];
  el.innerHTML = `${selectorAmbito()}
    <div class="tarjeta">
      <div class="resumen">
        <div><div class="cifra">${euros(mensual)}</div><div class="cifra-et">al mes${etAmb}</div></div>
        <div><div class="cifra">${eurosRedondo(mensual * 12)}</div><div class="cifra-et">al año</div></div>
      </div>${desglose}
      <div class="estados-mini">${ORDEN_ESTADOS.filter(e => cuenta[e]).map(e => `<button class="insignia ${ESTADOS[e].clase}" data-estado="${e}">${cuenta[e]} ${(cuenta[e] > 1 ? ESTADOS[e].plural : ESTADOS[e].nombre).toLowerCase()}</button>`).join('')}</div>
    </div>
    ${avisos.length ? `<div class="seccion-titulo">Avisos</div>${avisos.join('')}` : ''}
    <div class="seccion-titulo"><span>Cobros · ${esc(titulo)}</span><b>${euros(total)}</b></div>
    <div class="chips" id="chipsMesIni" style="padding-top:0">${chips}</div>
    <div class="tarjeta">${totales}${listaCobros(cobros, hoy) || `<p class="suave peq" style="margin:0">${vacio}</p>`}</div>`;

  $$('[data-id]', el).forEach(b => b.onclick = () => ir('ficha', { id: b.dataset.id }));
  $$('[data-estado]', el).forEach(b => b.onclick = () => { filtro.estado = b.dataset.estado; irTab('lista'); });
  enlazarAmbito(el, renderInicio);
  $$('#chipsMesIni .chip', el).forEach(b => b.onclick = () => { iniMes = b.dataset.mes === '' ? null : Number(b.dataset.mes); renderInicio(); });
  const chSel = $('#chipsMesIni .activo', el);
  if (chSel && iniMes !== null) chSel.scrollIntoView({ inline: 'center', block: 'nearest' });
  if ($('#vistoNov')) $('#vistoNov').onclick = () => { NOV = []; Almacen.escribir(CLAVE_NOV, NOV); renderInicio(); };
  if ($('#avisoSync')) $('#avisoSync').onclick = () => enviarAhora(false);
}
function aviso(s, clase, icono, html) {
  return `<button class="aviso ${clase}" data-id="${s.id}"><span class="ico">${ico(icono)}</span><div>${html}</div></button>`;
}

/* ---------- Lista ---------- */
const filtro = { estado: 'actuales', categoria: '', frecuencia: '', orden: 'cobro', texto: '' };
function fechaOrden(s) {
  switch (s.estado) {
    case 'activa': return s.proximoCobro || '9999';
    case 'prueba': return s.finPrueba || '9999';
    case 'pausada': return s.reanuda || '9998';
    case 'cancelada': return s.finAcceso || '9999';
    default: return '9999z';
  }
}
function renderLista() {
  $('#ambitoLista').innerHTML = selectorAmbito();
  enlazarAmbito($('#ambitoLista'), renderLista);
  const todas = subsAmbito();
  const cuenta = { actuales: 0, todas: todas.length };
  todas.forEach(s => { cuenta[s.estado] = (cuenta[s.estado] || 0) + 1; if (s.estado !== 'finalizada' && s.estado !== 'puntual') cuenta.actuales++; });
  const chips = [['actuales', 'Actuales'], ...ORDEN_ESTADOS.map(e => [e, ESTADOS[e].plural]), ['todas', 'Todas']];
  $('#chipsEstado').innerHTML = chips.filter(([k]) => k === 'actuales' || k === 'todas' || cuenta[k] || filtro.estado === k)
    .map(([k, t]) => `<button class="chip ${filtro.estado === k ? 'activo' : ''}" data-k="${k}">${t}<small>${cuenta[k] || 0}</small></button>`).join('');
  $$('#chipsEstado .chip').forEach(b => b.onclick = () => { filtro.estado = b.dataset.k; renderLista(); });
  const usadas = new Set(todas.map(s => s.categoria));
  $('#filtroCategoria').innerHTML = `<option value="">Todos los tipos</option>` +
    D.categorias.filter(c => usadas.has(c.id)).map(c => `<option value="${c.id}" ${filtro.categoria === c.id ? 'selected' : ''}>${esc(c.icono + ' ' + c.nombre)}</option>`).join('');
  const frecs = ordenarFrec([...new Set(todas.map(frecClave))]);
  if (filtro.frecuencia && !frecs.includes(filtro.frecuencia)) filtro.frecuencia = '';
  $('#filtroFrecuencia').innerHTML = `<option value="">Todas las frecuencias</option>` +
    frecs.map(k => `<option value="${k}" ${filtro.frecuencia === k ? 'selected' : ''}>${esc(frecNombre(k))}</option>`).join('');
  $('#orden').value = filtro.orden;
  if ($('#buscar').value !== filtro.texto) $('#buscar').value = filtro.texto;

  const q = sinTildes(filtro.texto.trim());
  let lista = todas.filter(s => {
    if (filtro.estado === 'actuales' && (s.estado === 'finalizada' || (s.estado === 'puntual' && filtro.frecuencia !== 'unico'))) return false;
    if (!['actuales', 'todas'].includes(filtro.estado) && s.estado !== filtro.estado) return false;
    if (filtro.categoria && s.categoria !== filtro.categoria) return false;
    if (filtro.frecuencia && frecClave(s) !== filtro.frecuencia) return false;
    if (q && !sinTildes([s.nombre, s.entidad, s.notas, s.cuenta, categoria(s.categoria).nombre].join(' ')).includes(q)) return false;
    return true;
  });
  const cmp = {
    cobro: (a, b) => a.estado === 'puntual' && b.estado === 'puntual' ? (b.alta || '').localeCompare(a.alta || '') : fechaOrden(a) < fechaOrden(b) ? -1 : fechaOrden(a) > fechaOrden(b) ? 1 : a.nombre.localeCompare(b.nombre, 'es'),
    importe: (a, b) => S.mensual(b) - S.mensual(a),
    nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }),
    alta: (a, b) => (b.alta || '').localeCompare(a.alta || ''),
  }[filtro.orden];
  lista.sort(cmp);
  const total = lista.filter(S.pagando).reduce((t, s) => t + S.mensual(s), 0);
  const hoy = F.hoy();
  $('#lista').innerHTML = lista.length ? lista.map(s => `
    <button class="item ${s.estado === 'finalizada' || (s.estado === 'puntual' && s.alta < hoy) ? 'apagada' : ''}" data-id="${s.id}">
      ${avatar(s)}
      <div class="cuerpo"><div class="nom">${esc(s.nombre)}${etqCasa(s)}</div><div class="sub">${s.estado !== 'activa' ? `<span class="${ESTADOS[s.estado].clase}">●</span> ` : ''}${s.entidad ? esc(s.entidad) + ' · ' : ''}${esc(S.situacion(s, hoy))}</div></div>
      <div class="der"><div class="imp">${euros(S.importe(s))}</div><div class="per">${esc(P.sufijo(s.n, s.unidad))}</div></div>
    </button>`).join('') +
    (total ? `<p class="peq suave centro">${lista.length} ${lista.length === 1 ? 'suscripción' : 'suscripciones'} · activas: ${euros(total)} al mes</p>` : '')
    : vacioHtml('magnifying-glass', `<p>${todas.length ? 'No hay suscripciones con estos filtros.' : 'Aún no hay suscripciones.'}</p>`);
  $$('#lista .item').forEach(b => b.onclick = () => ir('ficha', { id: b.dataset.id }));
}
$('#buscar').addEventListener('input', e => { filtro.texto = e.target.value; renderLista(); });
$('#filtroCategoria').addEventListener('change', e => { filtro.categoria = e.target.value; renderLista(); });
$('#filtroFrecuencia').addEventListener('change', e => { filtro.frecuencia = e.target.value; renderLista(); });
$('#orden').addEventListener('change', e => { filtro.orden = e.target.value; renderLista(); });

/* ---------- Ficha ---------- */
function duracion(desde, hasta) {
  const d1 = F.fecha(desde), d2 = F.fecha(hasta);
  let meses = (d2.getFullYear() - d1.getFullYear()) * 12 + d2.getMonth() - d1.getMonth();
  if (d2.getDate() < d1.getDate()) meses--;
  if (meses < 1) { const d = F.dias(desde, hasta); return d + (d === 1 ? ' día' : ' días'); }
  const a = Math.floor(meses / 12), m = meses % 12;
  return [a ? a + (a === 1 ? ' año' : ' años') : '', m ? m + (m === 1 ? ' mes' : ' meses') : ''].filter(Boolean).join(' y ');
}
function renderFicha({ id }) {
  const s = D.subs[id];
  const el = $('#p-ficha');
  if (!s) { el.innerHTML = '<div class="vacio">Esta suscripción ya no existe.</div>'; return; }
  $('#titulo').textContent = s.nombre;
  const hoy = F.hoy();
  const cat = categoria(s.categoria), met = metodo(s.metodo);
  const mensual = S.mensual(s);
  const puntual = S.esPuntual(s);
  let equivalente = '';
  if (puntual) equivalente = 'Pago puntual';
  else if (s.unidad === 'mes' && s.n === 1) equivalente = eurosRedondo(mensual * 12) + ' al año';
  else equivalente = '≈ ' + euros(mensual) + ' al mes · ' + eurosRedondo(mensual * 12) + ' al año';

  const acciones = {
    activa: [['pausada', 'pause', 'Pausar'], ['cancelada', 'sign-out', 'Darme de baja']],
    prueba: [['activa', 'check', 'Ya es de pago'], ['cancelada', 'sign-out', 'Cancelar la prueba']],
    pausada: [['activa', 'play', 'Reanudar'], ['cancelada', 'sign-out', 'Darme de baja']],
    cancelada: [['anular', 'arrow-counter-clockwise', 'Anular la baja'], ['finalizada', 'stop', 'Ya ha terminado']],
    finalizada: [['activa', 'arrows-clockwise', 'Volver a darme de alta'], ['prueba', 'hourglass', 'Nueva prueba']],
  }[s.estado] || [];

  const datos = [];
  if (s.estado === 'activa') datos.push(['Próximo cobro', F.valida(s.proximoCobro) ? F.ddmmaaaa(s.proximoCobro) + ' (' + F.relativa(s.proximoCobro, hoy) + ')' : '—']);
  if (s.estado === 'prueba') datos.push(['Fin de la prueba', F.ddmmaaaa(s.finPrueba) + ' (' + F.relativa(s.finPrueba, hoy) + ')']);
  if (s.estado === 'pausada') datos.push(['Se reanuda', F.valida(s.reanuda) ? F.ddmmaaaa(s.reanuda) : 'Sin fecha']);
  if (s.estado === 'cancelada') datos.push(['Acceso hasta', F.ddmmaaaa(s.finAcceso) + ' (' + F.relativa(s.finAcceso, hoy) + ')']);
  if (s.estado === 'finalizada') datos.push(['Terminó', F.ddmmaaaa(s.estadoDesde)]);
  if (puntual && F.valida(s.alta)) datos.push(['Fecha del pago', F.ddmmaaaa(s.alta) + (s.alta > hoy ? ' (' + F.relativa(s.alta, hoy) + ')' : '')]);
  datos.push(['Periodicidad', P.nombre(s.n, s.unidad)]);
  if (s.entidad) datos.push(['Entidad', s.entidad]);
  datos.push(['Tipo', cat.icono + ' ' + cat.nombre]);
  datos.push(['Se paga con', s.casa ? 'Cuenta de la casa' : 'Mi dinero']);
  if (met) datos.push(['Pago', met.nombre]);
  if (s.cuenta) datos.push(['Cuenta', s.cuenta]);
  if (F.valida(s.alta) && !puntual) {
    datos.push(['Alta', F.ddmmaaaa(s.alta)]);
    const hasta = s.estado === 'finalizada' && F.valida(s.estadoDesde) ? s.estadoDesde : hoy;
    if (s.alta <= hasta) datos.push([s.estado === 'finalizada' ? 'Duró' : 'Desde hace', duracion(s.alta, hasta)]);
    datos.push(['Pagado (aprox.)', euros(S.pagado(s, hoy))]);
  }
  if (s.estado === 'finalizada') { const ah = S.ahorro(s, hoy); if (ah > 0) datos.push(['Ahorrado desde la baja', euros(ah)]); }

  const precios = S.precios(s);
  const htmlPrecios = precios.map((p, i) => {
    let dif = '';
    if (i > 0) {
      const ant = precios[i - 1].importe, pct = ant ? (p.importe - ant) / ant * 100 : 0;
      dif = ` <span class="${pct >= 0 ? 'sube' : 'baja'}">${pct >= 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')} %</span>`;
    }
    return `<li><span>${i === 0 ? 'Desde el alta' : 'Desde el ' + F.ddmmaaaa(p.desde)}</span><span>${euros(p.importe)}${dif}${precios.length > 1 ? ` <button class="btn-mini" data-borrar-precio="${i}" aria-label="Borrar este precio">${ico('x', 'p')}</button>` : ''}</span></li>`;
  }).reverse().join('');
  const htmlEstados = S.historial(s).map(h => `<li><span>${F.ddmmaaaa(h.fecha)}</span><span>${insignia(h.estado)}${h.auto ? ' <span class="peq suave">auto</span>' : ''}</span></li>`).reverse().join('');

  el.innerHTML = `
    <div class="tarjeta">
      <div class="cabecera-ficha">${avatar(s, 'grande')}<div><h2>${esc(s.nombre)}</h2>${s.entidad ? `<div class="suave peq" style="margin:-2px 0 6px">${esc(s.entidad)}</div>` : ''}${insignia(s.estado)}${etqCasa(s)}</div></div>
      <div class="precio-grande">${euros(S.importe(s))} <small>${esc(P.sufijo(s.n, s.unidad))}</small></div>
      <div class="suave peq">${equivalente}</div>
      <p style="margin:12px 0 0">${esc(S.situacion(s, hoy))}</p>
    </div>
    ${acciones.length ? `<div class="tarjeta"><h2>Estado</h2><div class="acciones-estado">${acciones.map(([e, i, t]) => `<button class="btn" data-a="${e}">${ico(i, 'm')}${t}</button>`).join('')}</div></div>` : ''}
    <div class="tarjeta"><dl class="datos" style="margin:0">${datos.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${s.url && /^https?:\/\//i.test(s.url) ? `<p style="margin:8px 0 0"><a class="enlace-baja" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${ico('arrow-square-out', 'm')}Gestionar o dar de baja</a></p>` : ''}</div>
    ${s.notas ? `<div class="tarjeta"><h2>Notas</h2><div class="notas">${esc(s.notas)}</div></div>` : ''}
    ${puntual ? '' : `<div class="tarjeta"><h2>Historial de precios</h2><ul class="historial">${htmlPrecios}</ul>
      <button class="btn ancho" id="cambiarPrecio" style="margin-top:10px">${ico('currency-eur', 'm')}Cambio de precio</button></div>
    <div class="tarjeta"><h2>Historial de estados</h2><ul class="historial">${htmlEstados}</ul></div>`}
    <div class="botones"><button class="btn prim" id="editar">${ico('pencil-simple')}Editar</button><button class="btn peligro" id="borrar">${ico('trash')}Borrar</button></div>`;

  $$('[data-a]', el).forEach(b => b.onclick = () => dialogoEstado(s, b.dataset.a));
  if ($('#cambiarPrecio')) $('#cambiarPrecio').onclick = () => dialogoPrecio(s);
  $('#editar').onclick = () => ir('editor', { id: s.id });
  $('#borrar').onclick = async () => {
    if (!await confirmar('¿Borrar ' + s.nombre + '?', 'Se borra con todo su historial. Si solo la has dejado, mejor usa «Darme de baja»: así cuenta en el ahorro.', 'Borrar', true)) return;
    delete D.subs[s.id];
    guardarDatos();
    Sync.marcarBorrado(s.id);
    programarEnvio(); pintarNube();
    toast('Borrada');
    atras();
  };
  $$('[data-borrar-precio]', el).forEach(b => b.onclick = async ev => {
    ev.stopPropagation();
    const i = Number(b.dataset.borrarPrecio);
    const p = precios[i];
    if (!await confirmar('¿Quitar este precio del historial?', euros(p.importe) + (i === 0 ? ' (precio inicial)' : ' desde el ' + F.ddmmaaaa(p.desde)), 'Quitar')) return;
    precios.splice(i, 1);
    if (i === 0 && precios.length) precios[0].desde = s.alta || precios[0].desde;
    s.precios = precios;
    tocar(s);
    renderFicha({ id });
  });
}

async function anularBaja(s) {
  const h = S.historial(s);
  const i = h.map(x => x.estado).lastIndexOf('cancelada');
  const prev = i > 0 ? h[i - 1] : null;
  const vuelve = prev ? prev.estado : 'activa';
  const txt = vuelve === 'prueba' ? 'Vuelve a estar en prueba hasta el ' + F.ddmmaaaa(s.finAcceso) + '.'
    : vuelve === 'pausada' ? 'Vuelve a estar pausada.'
    : 'Vuelve a estar activa. Próximo cobro: ' + F.ddmmaaaa(s.finAcceso || s.proximoCobro) + '.';
  if (!await confirmar('¿Anular la baja?', txt, 'Anular la baja')) return;
  if (i >= 0) s.historial = s.historial.filter(x => !(x.t === h[i].t && x.fecha === h[i].fecha && x.estado === 'cancelada'));
  s.estado = vuelve;
  s.estadoDesde = prev ? prev.fecha : F.hoy();
  if (vuelve === 'prueba') s.finPrueba = s.finAcceso;
  if (vuelve === 'activa' && F.valida(s.finAcceso)) { s.proximoCobro = s.finAcceso; s.ancla = s.ancla || Number(s.finAcceso.slice(8)); }
  delete s.finAcceso;
  S.actualizar(s, F.hoy());
  tocar(s);
  toast('Baja anulada');
  renderFicha({ id: s.id });
}

async function dialogoEstado(s, destino) {
  if (destino === 'anular') return anularBaja(s);
  const hoy = F.hoy();
  let html = '', titulo = '', ok = 'Guardar';
  switch (destino) {
    case 'activa': {
      let prox = hoy;
      if (s.estado === 'prueba' && F.valida(s.finPrueba)) prox = s.finPrueba > hoy ? hoy : s.finPrueba;
      if (s.estado === 'pausada' && F.valida(s.proximoCobro)) prox = s.proximoCobro >= hoy ? s.proximoCobro : hoy;
      titulo = { prueba: 'Pasa a ser de pago', pausada: 'Reanudar', finalizada: 'Volver a darme de alta' }[s.estado];
      html = campoFecha('fecha', 'Desde', hoy, true) +
        campoFecha('cobro', 'Próximo cobro', prox, true, 'A partir de esta fecha se calculan los cobros siguientes.');
      if (s.estado === 'finalizada') html += `<div class="dlg-campo"><label>Importe (€)</label><input name="importe" inputmode="decimal" value="${importeTexto(S.importe(s))}" required></div>`;
      break;
    }
    case 'prueba':
      titulo = 'Nueva prueba gratuita';
      html = campoFecha('fecha', 'Empieza', hoy, true) + campoFecha('fin', 'Termina', F.sumarDias(hoy, 30), true, 'Ese día se cobra si no la cancelas.');
      break;
    case 'pausada':
      titulo = 'Pausar ' + s.nombre;
      html = campoFecha('fecha', 'Desde', hoy, true) + campoFecha('fin', 'Se reanuda el (opcional)', '', false, 'Si pones fecha, ese día vuelve a estar activa y a cobrar.');
      break;
    case 'cancelada': {
      const def = s.estado === 'prueba' ? s.finPrueba : s.estado === 'activa' ? s.proximoCobro : hoy;
      titulo = s.estado === 'prueba' ? 'Cancelar la prueba' : 'Darme de baja';
      html = campoFecha('fecha', 'Fecha de la baja', hoy, true) +
        campoFecha('fin', 'Tengo acceso hasta', F.valida(def) && def >= hoy ? def : hoy, true, 'Ya no se cobra más. Si el acceso termina hoy, pasa directamente a «Finalizada».');
      ok = 'Confirmar la baja';
      break;
    }
    case 'finalizada':
      titulo = 'Ya ha terminado';
      html = campoFecha('fecha', 'Terminó el', F.valida(s.finAcceso) && s.finAcceso < hoy ? s.finAcceso : hoy, true);
      break;
  }
  const r = await dialogo({
    titulo, html, botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: ok, clase: 'prim' }],
    validar: d => {
      if ('fecha' in d && !F.valida(d.fecha)) return 'Falta la fecha.';
      if ('cobro' in d && !F.valida(d.cobro)) return 'Falta la fecha del próximo cobro.';
      if (destino === 'prueba' && (!F.valida(d.fin) || d.fin < d.fecha)) return 'La prueba tiene que terminar después de empezar.';
      if (destino === 'cancelada' && !F.valida(d.fin)) return 'Pon hasta cuándo tienes acceso.';
      if (destino === 'pausada' && d.fin && d.fin <= d.fecha) return 'La reanudación tiene que ser después de la pausa.';
      if ('importe' in d && !(leerImporte(d.importe) >= 0)) return 'El importe no es válido.';
      return '';
    },
  });
  if (r.boton !== 'ok') return;
  const d = r.datos;
  const fecha = d.fecha || hoy;
  switch (destino) {
    case 'activa':
      if (d.importe !== undefined) {
        const imp = leerImporte(d.importe);
        if (imp !== S.importe(s)) { s.precios = (s.precios || []).filter(p => p.desde !== fecha); s.precios.push({ desde: fecha, importe: imp }); }
      }
      S.cambiarEstado(s, 'activa', fecha);
      s.proximoCobro = d.cobro; s.ancla = Number(d.cobro.slice(8));
      delete s.finPrueba; delete s.reanuda; delete s.finAcceso;
      break;
    case 'prueba':
      S.cambiarEstado(s, 'prueba', fecha); s.finPrueba = d.fin; delete s.finAcceso; delete s.reanuda;
      break;
    case 'pausada':
      S.cambiarEstado(s, 'pausada', fecha); if (d.fin) s.reanuda = d.fin; else delete s.reanuda;
      break;
    case 'cancelada':
      S.cambiarEstado(s, 'cancelada', fecha); s.finAcceso = d.fin;
      if (s.estado === 'cancelada' && F.valida(s.proximoCobro) && s.proximoCobro > d.fin) s.proximoCobro = d.fin;
      delete s.reanuda;
      break;
    case 'finalizada':
      S.cambiarEstado(s, 'finalizada', fecha); delete s.reanuda;
      break;
  }
  S.actualizar(s, hoy);
  tocar(s);
  toast(ESTADOS[s.estado].nombre);
  renderFicha({ id: s.id });
}

async function dialogoPrecio(s, nuevo) {
  const hoy = F.hoy();
  const def = s.estado === 'activa' && F.valida(s.proximoCobro) ? s.proximoCobro : hoy;
  const r = await dialogo({
    titulo: 'Cambio de precio',
    texto: 'Ahora: ' + euros(S.importe(s)) + ' ' + P.sufijo(s.n, s.unidad),
    html: `<div class="dlg-campo"><label for="dlg-imp">Nuevo importe (€)</label><input id="dlg-imp" name="importe" inputmode="decimal" value="${nuevo != null ? importeTexto(nuevo) : ''}" required></div>` +
      campoFecha('desde', 'Desde', def, true, 'Normalmente, el próximo cobro.'),
    botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Guardar', clase: 'prim' }],
    validar: d => !(leerImporte(d.importe) >= 0) ? 'El importe no es válido.' : !F.valida(d.desde) ? 'Falta la fecha.' : '',
  });
  if (r.boton !== 'ok') return false;
  const imp = leerImporte(r.datos.importe);
  s.precios = (s.precios || []).filter(p => p.desde !== r.datos.desde);
  s.precios.push({ desde: r.datos.desde, importe: imp });
  tocar(s);
  if (actual().p === 'ficha') renderFicha({ id: s.id });
  toast('Precio actualizado');
  return true;
}

/* ---------- Editor ---------- */
let ed = null; // { s (copia), nueva, foto }
function valoresEditor() {
  const f = $('#p-editor');
  if (!f.querySelector('#e-nombre')) return '';
  return JSON.stringify($$('input, select, textarea', f).map(i => i.type === 'checkbox' ? i.checked : i.value)) + '|' + ed.s.icono + '|' + ed.s.color + '|' + ed.estado;
}
function editorSucio() { return !!ed && valoresEditor() !== ed.foto; }

function renderEditor({ id }) {
  const hoy = F.hoy();
  const nueva = !id;
  const s = nueva
    ? { id: S.nuevoId(), nombre: '', categoria: D.categorias[0].id, icono: '', color: COLORES[Math.floor(Math.random() * COLORES.length)], n: 1, unidad: 'mes', metodo: D.metodos[0].id, alta: hoy, proximoCobro: F.sumarMeses(hoy, 1), precios: [], historial: [] }
    : clonar(D.subs[id]);
  ed = { s, nueva, estado: nueva || s.estado === 'puntual' ? 'activa' : s.estado };
  $('#titulo').textContent = nueva ? 'Nueva suscripción' : 'Editar';
  const el = $('#p-editor');
  const optsCat = D.categorias.map(c => `<option value="${c.id}" ${c.id === s.categoria ? 'selected' : ''}>${esc(c.icono + ' ' + c.nombre)}</option>`).join('');
  const optsMet = `<option value="">—</option>` + D.metodos.map(m => `<option value="${m.id}" ${m.id === s.metodo ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('');
  el.innerHTML = `
    <div class="vista-previa"><div id="e-avatar"></div><div class="suave peq">Toca un icono y un color</div></div>
    <div class="campo"><label for="e-nombre">Nombre</label><input id="e-nombre" value="${esc(s.nombre)}" placeholder="Netflix, Spotify, gimnasio…" autocomplete="off" enterkeyhint="next"></div>
    <div class="campo"><label for="e-entidad">Entidad (opcional)</label><input id="e-entidad" value="${esc(s.entidad || '')}" list="e-entidades" placeholder="Empresa u organización: Cruz Roja, Movistar…" autocomplete="off">
      <datalist id="e-entidades">${[...new Set(subs().map(x => x.entidad).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es')).map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
    <div class="campo"><span class="et">Icono</span><div class="iconos" id="e-iconos"></div></div>
    <div class="campo"><span class="et">Color</span><div class="colores" id="e-colores"></div></div>
    <div class="campo"><label for="e-categoria">Tipo</label><select id="e-categoria">${optsCat}</select></div>
    <div class="dos">
      <div class="campo"><label for="e-importe">${nueva ? 'Importe' : 'Importe actual'}</label><div class="importe-campo"><input id="e-importe" inputmode="decimal" value="${nueva ? '' : importeTexto(S.importe(s))}" placeholder="0,00"></div></div>
      <div class="campo"><label for="e-n">Cada</label><div class="periodo"><input id="e-n" type="number" min="1" max="60" inputmode="numeric" value="${s.n}"><select id="e-unidad">
        <option value="semana" ${s.unidad === 'semana' ? 'selected' : ''}>semanas</option><option value="mes" ${s.unidad === 'mes' ? 'selected' : ''}>meses</option><option value="año" ${s.unidad === 'año' ? 'selected' : ''}>años</option><option value="unico" ${s.unidad === 'unico' ? 'selected' : ''}>pago único</option></select></div></div>
    </div>
    <div class="atajos" id="e-atajos" style="margin:-6px 0 14px"></div>
    <div id="e-bloque-estado">${nueva || s.estado === 'puntual' ? `<div class="campo"><span class="et">Estado</span><div class="estado-opciones" id="e-estados">${ESTADOS_PERIODICOS.map(e => `<button type="button" class="${ESTADOS[e].clase}" data-e="${e}">${ESTADOS[e].nombre}</button>`).join('')}</div></div>`
      : `<div class="campo"><span class="et">Estado</span>${insignia(s.estado)} <span class="peq suave">· se cambia desde la ficha</span></div>`}</div>
    <div id="e-fechas"></div>
    <div class="dos">
      <div class="campo"><label for="e-alta" id="e-alta-et">Fecha de alta</label><input id="e-alta" type="date" value="${esc(s.alta || '')}"></div>
      <div class="campo"><label for="e-metodo">Pago con</label><select id="e-metodo">${optsMet}</select></div>
    </div>
    <div class="campo"><div class="opcion caja-casa"><label for="e-casa"><span>${ico('house', 'oi')}<span>Se paga con la cuenta de la casa<br><span class="peq suave">Cuenta en «Casa» en lugar de en «Mías»</span></span></span></label>${interruptor('e-casa', !!s.casa)}</div></div>
    <div class="campo"><label for="e-cuenta">Cuenta (opcional)</label><input id="e-cuenta" value="${esc(s.cuenta || '')}" placeholder="Correo o usuario con el que te diste de alta" autocomplete="off"></div>
    <div class="campo"><label for="e-url">Enlace para gestionar o darse de baja (opcional)</label><input id="e-url" type="url" inputmode="url" value="${esc(s.url || '')}" placeholder="https://…" autocomplete="off"></div>
    <div class="campo"><label for="e-notas">Notas</label><textarea id="e-notas" placeholder="Plan, con quién la compartes, condiciones…">${esc(s.notas || '')}</textarea></div>
    <div class="barra-guardar"><button class="btn" id="e-cancelar">Cancelar</button><button class="btn prim" id="e-guardar">Guardar</button></div>`;

  const pintarAvatar = () => { $('#e-avatar').innerHTML = avatar(Object.assign({}, s, { categoria: $('#e-categoria').value }), 'grande'); };
  const pintarIconos = () => {
    const cat = categoria($('#e-categoria').value);
    const lista = [cat.icono, ...ICONOS.filter(i => i !== cat.icono)];
    const propio = s.icono && !lista.includes(s.icono) ? s.icono : '';
    $('#e-iconos').innerHTML = lista.map(i => `<button type="button" class="${(s.icono || cat.icono) === i ? 'activo' : ''}" data-i="${i}">${i}</button>`).join('') +
      `<input id="e-icono-propio" maxlength="4" placeholder="otro" value="${esc(propio)}" aria-label="Otro emoji">`;
    $$('#e-iconos button').forEach(b => b.onclick = () => { s.icono = b.dataset.i === cat.icono ? '' : b.dataset.i; pintarIconos(); pintarAvatar(); });
    $('#e-icono-propio').oninput = e => { const v = e.target.value.trim(); s.icono = v; $$('#e-iconos button').forEach(b => b.classList.toggle('activo', !v && b.dataset.i === (s.icono || cat.icono))); pintarAvatar(); };
  };
  $('#e-colores').innerHTML = COLORES.map(c => `<button type="button" style="background:${c}" data-c="${c}" aria-label="Color"></button>`).join('');
  const pintarColores = () => $$('#e-colores button').forEach(b => b.classList.toggle('activo', b.dataset.c === s.color));
  $$('#e-colores button').forEach(b => b.onclick = () => { s.color = b.dataset.c; pintarColores(); pintarAvatar(); });
  $('#e-categoria').onchange = () => { pintarIconos(); pintarAvatar(); };

  const ATAJOS = [['Mensual', 1, 'mes'], ['Anual', 1, 'año'], ['Puntual', 1, 'unico'], ['Trimestral', 3, 'mes'], ['Semestral', 6, 'mes'], ['Semanal', 1, 'semana']];
  const pintarAtajos = () => {
    const n = Number($('#e-n').value), u = $('#e-unidad').value;
    // pago puntual: sin «cada N», sin estado ni próximo cobro; la fecha es la del pago
    const p = u === 'unico';
    $('#e-n').hidden = p;
    $('.periodo', el).style.gridTemplateColumns = p ? '1fr' : '';
    $('label[for="e-n"]').textContent = p ? 'Frecuencia' : 'Cada';
    $('#e-bloque-estado').hidden = p;
    $('#e-fechas').hidden = p;
    $('#e-alta-et').textContent = p ? 'Fecha del pago' : 'Fecha de alta';
    $('#e-atajos').innerHTML = ATAJOS.map(([t, an, au]) => `<button type="button" class="${an === n && au === u ? 'activo' : ''}" data-n="${an}" data-u="${au}">${t}</button>`).join('');
    $$('#e-atajos button').forEach(b => b.onclick = () => { $('#e-n').value = b.dataset.n; $('#e-unidad').value = b.dataset.u; pintarAtajos(); });
  };
  $('#e-n').oninput = pintarAtajos; $('#e-unidad').onchange = pintarAtajos;

  const pintarFechas = () => {
    const e = ed.estado;
    let h = '';
    if (e === 'activa') h = `<div class="campo"><label for="e-cobro">Próximo cobro</label><input id="e-cobro" type="date" value="${esc(s.proximoCobro || '')}"><p class="ayuda">Los siguientes se calculan solos.</p></div>`;
    if (e === 'prueba') h = `<div class="campo"><label for="e-finprueba">La prueba termina el</label><input id="e-finprueba" type="date" value="${esc(s.finPrueba || F.sumarDias(hoy, 30))}"><p class="ayuda">Ese día pasa a «Activa» y se cobra el importe de arriba, salvo que la canceles antes.</p></div>`;
    if (e === 'pausada') h = `<div class="campo"><label for="e-reanuda">Se reanuda el (opcional)</label><input id="e-reanuda" type="date" value="${esc(s.reanuda || '')}"></div>`;
    if (e === 'cancelada') h = `<div class="campo"><label for="e-finacceso">Tengo acceso hasta</label><input id="e-finacceso" type="date" value="${esc(s.finAcceso || s.proximoCobro || '')}"></div>`;
    if (e === 'finalizada') h = `<div class="campo"><label for="e-fin">Terminó el</label><input id="e-fin" type="date" value="${esc(s.estadoDesde || hoy)}"></div>`;
    $('#e-fechas').innerHTML = h;
    $$('#e-estados button').forEach(b => b.classList.toggle('activo', b.dataset.e === e));
  };
  $$('#e-estados button').forEach(b => b.onclick = () => { ed.estado = b.dataset.e; pintarFechas(); });

  pintarIconos(); pintarColores(); pintarAvatar(); pintarAtajos(); pintarFechas();
  $('#e-cancelar').onclick = () => atras();
  $('#e-guardar').onclick = guardarEditor;
  ed.foto = valoresEditor();
  if (nueva) setTimeout(() => $('#e-nombre').focus(), 80);
}

async function guardarEditor() {
  if (!ed || ed.guardando) return;
  const s = ed.s, hoy = F.hoy();
  const v = id => { const el = $('#' + id); return el ? el.value.trim() : ''; };
  const nombre = v('e-nombre');
  const importe = leerImporte(v('e-importe'));
  const n = Math.max(1, Math.min(60, parseInt(v('e-n'), 10) || 1));
  const error = !nombre ? 'Falta el nombre.' : !(importe >= 0) ? 'Falta el importe (puede ser 0).' : '';
  if (error) { toast(error); ($('#' + (!nombre ? 'e-nombre' : 'e-importe'))).focus(); return; }
  const alta = F.valida(v('e-alta')) ? v('e-alta') : '';
  const puntual = v('e-unidad') === 'unico';
  const eraPuntual = !ed.nueva && S.esPuntual(D.subs[s.id]);
  const rehacer = ed.nueva || eraPuntual; // historial y precios desde cero
  if (puntual) {
    if (!alta) { toast('Pon la fecha del pago.'); $('#e-alta').focus(); return; }
    if (!ed.nueva && !eraPuntual) {
      ed.guardando = true;
      let r;
      try {
        r = await dialogo({ titulo: '¿Convertir en pago puntual?', texto: 'Se pierden su historial de estados y de precios, y deja de contar en el gasto mensual.', botones: [{ id: 'cancelar', txt: 'Volver' }, { id: 'ok', txt: 'Convertir', clase: 'prim' }] });
      } finally { if (ed) ed.guardando = false; }
      if (r.boton !== 'ok') return;
    }
  }
  const e = puntual ? 'puntual' : ed.estado;
  const fechas = { cobro: v('e-cobro'), finPrueba: v('e-finprueba'), reanuda: v('e-reanuda'), finAcceso: v('e-finacceso'), fin: v('e-fin') };
  const falta = (cond, id, txt) => { if (cond) { toast(txt); $('#' + id).focus(); } return cond; };
  if (e === 'activa' && falta(!F.valida(fechas.cobro), 'e-cobro', 'Pon la fecha del próximo cobro.')) return;
  if (e === 'prueba' && falta(!F.valida(fechas.finPrueba), 'e-finprueba', 'Pon cuándo termina la prueba.')) return;
  if (e === 'cancelada' && falta(!F.valida(fechas.finAcceso), 'e-finacceso', 'Pon hasta cuándo tienes acceso.')) return;
  if (e === 'finalizada' && falta(!F.valida(fechas.fin), 'e-fin', 'Pon cuándo terminó.')) return;
  if (alta && e === 'finalizada' && fechas.fin < alta) { toast('No puede terminar antes del alta.'); return; }

  // ¿Ha cambiado el importe de una suscripción que ya existía? Cambio de precio o corrección
  let cambioPrecio = null; // { desde } o 'corregir'
  if (!rehacer && !puntual && Math.abs(importe - S.importe(D.subs[s.id])) > 0.004) {
    ed.guardando = true;
    try {
      const anterior = S.importe(D.subs[s.id]);
      const r = await dialogo({
        titulo: 'Has cambiado el importe',
        texto: euros(anterior) + ' → ' + euros(importe) + '. ¿Ha cambiado el precio o estabas corrigiendo un error?',
        columna: true,
        botones: [{ id: 'cambio', txt: 'Ha cambiado el precio', clase: 'prim' }, { id: 'corregir', txt: 'Corregir el importe (sin historial)' }, { id: 'cancelar', txt: 'Volver' }],
      });
      if (!r.boton) return;
      if (r.boton === 'corregir') cambioPrecio = 'corregir';
      else {
        const def = e === 'activa' && F.valida(fechas.cobro) ? fechas.cobro : hoy;
        const r2 = await dialogo({
          titulo: 'Nuevo precio: ' + euros(importe), html: campoFecha('desde', 'Desde', def, true, 'Normalmente, el próximo cobro. Los cobros anteriores se calculan con el precio antiguo.'),
          botones: [{ id: 'cancelar', txt: 'Volver' }, { id: 'ok', txt: 'Guardar', clase: 'prim' }],
          validar: d => F.valida(d.desde) ? '' : 'Falta la fecha.',
        });
        if (r2.boton !== 'ok') return;
        cambioPrecio = { desde: r2.datos.desde };
      }
    } finally { if (ed) ed.guardando = false; }
  }

  const periodoCambia = !ed.nueva && (s.n !== n || s.unidad !== v('e-unidad'));
  s.nombre = nombre;
  s.entidad = v('e-entidad');
  s.categoria = v('e-categoria');
  s.n = n; s.unidad = v('e-unidad');
  s.metodo = v('e-metodo');
  if ($('#e-casa').checked) s.casa = true; else delete s.casa;
  s.cuenta = v('e-cuenta');
  const url = v('e-url');
  s.url = url && !/^https?:\/\//i.test(url) ? 'https://' + url : url;
  s.notas = $('#e-notas').value.trim();
  s.alta = alta;

  if (e === 'activa' && (s.proximoCobro !== fechas.cobro || periodoCambia || ed.nueva)) { s.proximoCobro = fechas.cobro; s.ancla = Number(fechas.cobro.slice(8)); }
  if (e === 'prueba') s.finPrueba = fechas.finPrueba;
  if (e === 'pausada') { if (F.valida(fechas.reanuda)) s.reanuda = fechas.reanuda; else delete s.reanuda; }
  if (e === 'cancelada') s.finAcceso = fechas.finAcceso;

  if (puntual) S.hacerPuntual(s, alta, importe);
  else if (rehacer) {
    const inicio = alta || hoy;
    s.precios = [{ desde: inicio, importe }];
    s.historial = [];
    if (e === 'prueba' || e === 'activa') S.cambiarEstado(s, e, inicio);
    else {
      // estuvo activa desde el alta hasta ahora (o hasta que terminó)
      S.cambiarEstado(s, 'activa', inicio);
      S.cambiarEstado(s, e, e === 'finalizada' ? fechas.fin : (hoy > inicio ? hoy : inicio));
    }
    if (e === 'prueba') delete s.proximoCobro;
    if (e === 'pausada' || e === 'finalizada') s.proximoCobro = inicio;
    if (e === 'cancelada') s.proximoCobro = fechas.finAcceso;
    if (e !== 'activa' && s.proximoCobro) s.ancla = Number(s.proximoCobro.slice(8));
  } else {
    if (e === 'finalizada' && fechas.fin !== s.estadoDesde) {
      const ult = S.historial(s).pop();
      if (ult && ult.estado === 'finalizada') { const o = s.historial.find(x => x.t === ult.t && x.fecha === ult.fecha); if (o) o.fecha = fechas.fin; }
      s.estadoDesde = fechas.fin;
    }
    // el primer precio y el primer estado empiezan en el alta
    const pr = S.precios(s);
    if (pr.length && alta && pr[0].desde !== alta && (pr.length === 1 || alta < pr[1].desde)) { pr[0].desde = alta; s.precios = pr; }
    const h = S.historial(s);
    if (h.length && alta && h[0].fecha !== alta && (h.length === 1 || alta <= h[1].fecha)) { const o = s.historial.find(x => x.t === h[0].t && x.fecha === h[0].fecha); if (o) o.fecha = alta; }
    if (cambioPrecio === 'corregir') { const p = S.precios(s); p[p.length - 1].importe = importe; s.precios = p; }
    else if (cambioPrecio) { s.precios = S.precios(s).filter(p => p.desde !== cambioPrecio.desde); s.precios.push({ desde: cambioPrecio.desde, importe }); }
  }
  S.actualizar(s, hoy);
  tocar(s);
  const nueva = ed.nueva;
  ed = null;
  if (nueva) { toast('Añadida'); reemplazar('ficha', { id: s.id }); return; }
  toast('Guardado');
  atras();
}

/* ---------- Estadísticas ---------- */
/* Barras horizontales; con «b» (comparativa), una segunda barra más fina con el otro año */
function barras(filas, formato, conB) {
  const max = Math.max(...filas.map(f => Math.max(f.valor, conB ? (f.b || 0) : 0)), 0.0001);
  return `<div class="barras">${filas.map(f => {
    let dif = '';
    if (conB) dif = difTexto(f.valor, f.b || 0);
    return `<div class="barra-fila"><div class="cab"><span>${esc(f.nombre)}</span><b>${formato(f.valor)}${dif}</b></div>` +
      `<div class="barra-fondo"><div class="barra-relleno" style="width:${(f.valor / max * 100).toFixed(1)}%;${f.color ? 'background:' + f.color : ''}"></div></div>` +
      (conB ? `<div class="barra-fondo b"><div class="barra-relleno" style="width:${((f.b || 0) / max * 100).toFixed(1)}%"></div></div>` : '') + `</div>`;
  }).join('')}</div>`;
}
/* Diferencia de A respecto a B: más gasto en teja, menos en oliva */
function difTexto(a, b) {
  if (!b && !a) return '';
  if (!b) return ' <span class="dif mas">nuevo</span>';
  const pct = (a - b) / b * 100;
  if (Math.abs(pct) < 0.5) return ' <span class="dif suave">=</span>';
  return ` <span class="dif ${pct > 0 ? 'mas' : 'menos'}">${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)} %</span>`;
}
function mesLargo(i) { return F.MESES[i]; }

/* Todo lo que se calcula para un año (y, si se elige, un mes) */
function datosPeriodo(año, mes, hoy) {
  const todas = subsAmbito();
  const y = String(año);
  const ini = y + '-01-01', fin = y + '-12-31';
  const cobrosAño = [];
  todas.forEach(s => { for (const c of S.cobros(s, ini, fin, hoy)) cobrosAño.push(c); });
  cobrosAño.sort((x, z) => x.fecha < z.fecha ? -1 : x.fecha > z.fecha ? 1 : z.importe - x.importe);
  const meses = F.MESES_CORTOS.map((nombre, i) => ({ nombre, pag: {}, fut: {}, tot: 0, cobros: [] }));
  for (const c of cobrosAño) {
    const m = meses[Number(c.fecha.slice(5, 7)) - 1];
    const g = frecGrupo(frecClave(c.s));
    (c.futuro ? m.fut : m.pag)[g] = ((c.futuro ? m.fut : m.pag)[g] || 0) + c.importe;
    m.tot += c.importe; m.cobros.push(c);
  }
  const enPeriodo = f => (f || '').slice(0, 4) === y && (mes === null || Number(f.slice(5, 7)) - 1 === mes);
  const cobros = mes === null ? cobrosAño : meses[mes].cobros;
  const porFrec = {};
  let pagado = 0, previsto = 0;
  for (const c of cobros) {
    const k = frecClave(c.s);
    porFrec[k] = porFrec[k] || { total: 0, n: 0 };
    porFrec[k].total += c.importe; porFrec[k].n++;
    if (c.futuro) previsto += c.importe; else pagado += c.importe;
  }
  const agrupar = fn => { const m = {}; cobros.forEach(c => { const k = fn(c.s); m[k] = (m[k] || 0) + c.importe; }); return m; };
  const puntuales = todas.filter(s => S.esPuntual(s) && enPeriodo(s.alta));
  const fechaBaja = s => { const h = S.historial(s).filter(x => x.estado === 'cancelada'); return h.length ? h[h.length - 1].fecha : s.estadoDesde; };
  const bajas = todas.filter(s => (s.estado === 'cancelada' || s.estado === 'finalizada') && enPeriodo(fechaBaja(s))).sort((x, z) => S.mensual(z) - S.mensual(x));
  const cambios = [];
  todas.forEach(s => { const pr = S.precios(s); for (let i = 1; i < pr.length; i++) if (enPeriodo(pr[i].desde)) cambios.push({ s, fecha: pr[i].desde, de: pr[i - 1].importe, a: pr[i].importe }); });
  cambios.sort((x, z) => z.fecha.localeCompare(x.fecha));
  return {
    año, mes, meses, cobros, pagado, previsto, total: pagado + previsto, porFrec,
    porCat: agrupar(s => s.categoria || ''), porEnt: agrupar(s => s.entidad || ''), porMet: agrupar(s => s.metodo || ''), porSub: agrupar(s => s.id),
    puntuales, bajas, cambios, nSubs: new Set(cobros.map(c => c.s.id)).size,
    casa: cobros.filter(c => c.s.casa).reduce((t, c) => t + c.importe, 0),
  };
}

let estAño = null, estMes = null, estComp = null;
function renderEstadisticas() {
  const el = $('#p-estadisticas');
  const hoy = F.hoy();
  if (subs().length && !subsAmbito().length) {
    el.innerHTML = selectorAmbito() + vacioHtml('house', `<p>No hay suscripciones ${ambito() === 'casa' ? 'de la casa' : 'tuyas'} todavía.</p>`);
    enlazarAmbito(el, renderEstadisticas);
    return;
  }
  const todas = subsAmbito();
  if (!todas.length) { el.innerHTML = vacioHtml('chart-bar', '<p>Cuando añadas suscripciones, aquí verás cuánto gastas.</p>'); return; }

  // Años: desde la primera alta hasta el actual (o el de un pago puntual futuro)
  const actual = Number(hoy.slice(0, 4));
  let min = actual, max = actual;
  subs().forEach(s => { if (F.valida(s.alta)) { min = Math.min(min, Number(s.alta.slice(0, 4))); if (S.esPuntual(s)) max = Math.max(max, Number(s.alta.slice(0, 4))); } });
  const años = []; for (let y = max; y >= min; y--) años.push(y);
  if (!años.includes(estAño)) { estAño = actual; estMes = null; estComp = null; }
  if (estComp === estAño || (estComp !== null && !años.includes(estComp))) estComp = null;
  const A1 = datosPeriodo(estAño, estMes, hoy);
  const B = estComp !== null ? datosPeriodo(estComp, estMes, hoy) : null;
  const año = String(estAño), esActual = estAño === actual;
  const periodo = (d, corto) => d.mes === null ? String(d.año) : (corto ? F.MESES_CORTOS[d.mes] + ' ' : mesLargo(d.mes) + ' de ') + d.año;
  const enP = estMes === null ? 'en ' + año : 'en ' + mesLargo(estMes) + ' de ' + año;

  // Filtros
  const filtros = `<div class="filtros-est">
    <div><label for="f-año">Año</label><select id="f-año" class="sel-est">${años.map(y => `<option value="${y}" ${y === estAño ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
    <div><label for="f-mes">Mes</label><select id="f-mes" class="sel-est"><option value="">Todo el año</option>${F.MESES.map((m, i) => `<option value="${i}" ${estMes === i ? 'selected' : ''}>${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></div>
    ${años.length > 1 ? `<div class="comparar"><label for="f-comp">Comparar con</label><select id="f-comp" class="sel-est"><option value="">No comparar</option>${años.filter(y => y !== estAño).map(y => `<option value="${y}" ${y === estComp ? 'selected' : ''}>${estMes === null ? y : mesLargo(estMes) + ' de ' + y}</option>`).join('')}</select></div>` : ''}
  </div>`;

  // Gráfica de los 12 meses
  const maxMes = Math.max(...A1.meses.map(m => m.tot), ...(B ? B.meses.map(m => m.tot) : [0]), 0.0001);
  const grupos = ['1|mes', '1|año', '3|mes', '6|mes', 'unico', 'otras'];
  const gruposUsados = grupos.filter(g => A1.meses.some(m => m.pag[g] || m.fut[g]));
  const hayPrevisto = A1.meses.some(m => Object.keys(m.fut).length);
  const columnas = A1.meses.map((m, i) => {
    let cuerpo;
    if (B) {
      const mb = B.meses[i];
      cuerpo = `<div class="pares"><i style="height:${(m.tot / maxMes * 100).toFixed(2)}%;background:var(--c-secundario)"></i><i style="height:${(mb.tot / maxMes * 100).toFixed(2)}%;background:var(--c-comp)"></i></div>`;
    } else {
      let seg = '';
      for (const g of gruposUsados.slice().reverse()) {
        if (m.fut[g]) seg += `<div class="seg" style="height:${(m.fut[g] / maxMes * 100).toFixed(2)}%;background:${frecColor(g)};opacity:.4"></div>`;
        if (m.pag[g]) seg += `<div class="seg" style="height:${(m.pag[g] / maxMes * 100).toFixed(2)}%;background:${frecColor(g)}"></div>`;
      }
      cuerpo = `<div class="pila">${seg}</div>`;
    }
    const etiqueta = B ? `${mesLargo(i)}: ${euros(m.tot)} en ${año}, ${euros(B.meses[i].tot)} en ${estComp}` : `${mesLargo(i)}: ${euros(m.tot)}`;
    return `<button class="columna ${estMes === i ? 'sel' : ''}" data-mes="${i}" aria-label="${etiqueta}"><div class="valor">${m.tot ? Math.round(m.tot) : ''}</div>${cuerpo}<div class="mes">${m.nombre}</div></button>`;
  }).join('');
  const leyenda = B ? `<span><i class="marca-a"></i>${año}</span><span><i class="marca-b"></i>${estComp}</span>`
    : gruposUsados.map(g => `<span><i class="punto" style="background:${frecColor(g)}"></i>${esc(frecNombreGrupo(g))}</span>`).join('') + (hayPrevisto ? '<span class="suave">· claro: previsto</span>' : '');

  // Cifras
  const kpi = (v, t) => `<div><div class="cifra">${v}</div><div class="cifra-et">${t}</div></div>`;
  let kpis;
  if (estMes === null) kpis = esActual && A1.previsto ? kpi(eurosRedondo(A1.pagado), 'pagado hasta hoy') + kpi(eurosRedondo(A1.total), 'total previsto en ' + año)
    : kpi(eurosRedondo(A1.total), estAño > actual ? 'previsto en ' + año : 'total en ' + año) + kpi(euros(A1.total / 12), 'media al mes');
  else kpis = A1.pagado && A1.previsto ? kpi(euros(A1.pagado), 'cobrado') + kpi(euros(A1.previsto), 'previsto')
    : kpi(euros(A1.total), (A1.previsto ? 'previsto ' : 'total ') + enP) + kpi(A1.cobros.length, A1.cobros.length === 1 ? 'cobro' : 'cobros');

  // Detalle del mes elegido
  let detalle = '';
  if (estMes !== null) {
    const cs = A1.cobros;
    detalle = `<div class="detalle-mes"><div class="cab-detalle"><b>${mesLargo(estMes)[0].toUpperCase() + mesLargo(estMes).slice(1)} de ${año}</b><b>${euros(A1.total)}</b></div>` +
      (cs.length ? cs.map(c => `<button class="cobro" data-id="${c.s.id}"><i class="punto" style="background:${frecColor(frecClave(c.s))}"></i><span class="nom">${esc(c.s.nombre)} <span class="peq suave">· ${F.corta(c.fecha)}${c.futuro ? ' · previsto' : ''}</span></span><span class="imp">${euros(c.importe)}</span></button>`).join('')
        : '<p class="peq suave" style="margin:4px 0 0">Sin cobros este mes.</p>') + '</div>';
  }

  // Comparativa
  let comparativa = '';
  if (B) {
    const fila = (t, a, b, fmt, menosEsMejor) => {
      const d = a - b;
      const dTxt = !d ? '<span class="suave">=</span>' : `<span class="dif ${(d > 0) === (menosEsMejor !== false) ? 'mas' : 'menos'}">${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</span>`;
      return `<tr><td>${t}</td><td>${fmt(a)}</td><td>${fmt(b)}</td><td class="d">${dTxt}</td></tr>`;
    };
    const ent = n => String(n);
    const aviso = (A1.previsto && !B.previsto) || (B.previsto && !A1.previsto)
      ? `<p class="peq suave" style="margin:10px 0 0">${A1.previsto ? año : estComp} incluye ${euros(A1.previsto || B.previsto)} de cobros previstos que aún no han llegado.</p>` : '';
    comparativa = `<div class="tarjeta"><h2>${periodo(A1)} frente a ${periodo(B)}</h2>
      <div class="kpis" style="margin-bottom:12px">${kpi(euros(Math.abs(A1.total - B.total)), A1.total >= B.total ? 'más que en ' + periodo(B) : 'menos que en ' + periodo(B))}${kpi(difTexto(A1.total, B.total).replace(/<[^>]+>/g, '').trim() || '=', 'de diferencia')}</div>
      <table class="comp-tabla"><thead><tr><th></th><th><i class="marca-a"></i>${estAño}</th><th><i class="marca-b"></i>${estComp}</th><th>Dif.</th></tr></thead><tbody>
        ${fila('Total cobrado', A1.total, B.total, euros)}
        ${estMes === null ? fila('Media al mes', A1.total / 12, B.total / 12, euros) : ''}
        ${fila('Cobros', A1.cobros.length, B.cobros.length, ent)}
        ${fila('Suscripciones con cobros', A1.nSubs, B.nSubs, ent)}
        ${fila('Pagos puntuales', A1.puntuales.reduce((t, x) => t + S.importe(x), 0), B.puntuales.reduce((t, x) => t + S.importe(x), 0), euros)}
        ${fila('Bajas', A1.bajas.length, B.bajas.length, ent, false)}
        ${fila('Cambios de precio', A1.cambios.length, B.cambios.length, ent)}
      </tbody></table>${aviso}</div>`;
  }

  // Repartos (con la otra barra si se compara)
  const filasDe = (mA, mB, nombre, color) => {
    const claves = [...new Set([...Object.keys(mA), ...Object.keys(mB || {})])];
    return claves.map(k => ({ k, nombre: nombre(k), valor: mA[k] || 0, b: mB ? mB[k] || 0 : 0, color: color ? color(k) : '' }))
      .filter(f => f.valor || f.b).sort((x, z) => z.valor - x.valor || z.b - x.b);
  };
  const nomCat = k => { const c = categoria(k); return c.icono + ' ' + c.nombre; };
  const nomSub = id => { const x = D.subs[id]; return x ? (x.icono || categoria(x.categoria).icono) + ' ' + x.nombre : '—'; };
  const frecA = {}, frecB = {};
  Object.entries(A1.porFrec).forEach(([k, v]) => { frecA[k] = v.total; });
  if (B) Object.entries(B.porFrec).forEach(([k, v]) => { frecB[k] = v.total; });
  const barrasFrec = filasDe(frecA, B ? frecB : null, k => frecNombre(k) + (A1.porFrec[k] ? ' · ' + A1.porFrec[k].n + (A1.porFrec[k].n === 1 ? ' cobro' : ' cobros') : ''), k => frecColor(k));
  const tarjeta = (titulo, filas) => filas.length ? `<div class="tarjeta"><h2>${titulo}</h2>${barras(filas, euros, !!B)}</div>` : '';
  const hayEnt = A1.cobros.some(c => c.s.entidad) || (B && B.cobros.some(c => c.s.entidad));

  // Ahora (año actual, sin mes ni comparativa)
  let ahora = '';
  if (esActual && estMes === null && !B) {
    const activas = todas.filter(S.pagando);
    const mensual = activas.reduce((t, x) => t + S.mensual(x), 0);
    let proximo12 = 0;
    todas.forEach(x => S.cobros(x, F.sumarDias(hoy, 1), F.sumarMeses(hoy, 12), hoy).forEach(c => { proximo12 += c.importe; }));
    ahora = `<div class="tarjeta"><h2>Ahora</h2><div class="kpis">
      ${kpi(euros(mensual), 'al mes')}${kpi(eurosRedondo(mensual * 12), 'al año')}
      ${kpi(activas.length, activas.length === 1 ? 'activa' : 'activas')}${kpi(eurosRedondo(proximo12), 'próximos 12 meses (previsto)')}
    </div></div>`;
  }

  const totalPuntual = A1.puntuales.reduce((t, x) => t + S.importe(x), 0);
  const porEntPuntual = {};
  A1.puntuales.forEach(x => { const k = x.entidad || x.nombre; porEntPuntual[k] = (porEntPuntual[k] || 0) + S.importe(x); });
  const ahorroMes = A1.bajas.reduce((t, x) => t + S.mensual(x), 0);
  const ahorrado = A1.bajas.reduce((t, x) => t + S.ahorro(x, hoy), 0);

  let tarjCasa = '';
  if (ambito() === 'todas' && hayCasa() && A1.total) {
    const fCasa = (d) => ({ mias: d.total - d.casa, casa: d.casa });
    const a = fCasa(A1), bb = B ? fCasa(B) : null;
    tarjCasa = tarjeta('Mías y de la casa ' + enP, [
      { nombre: 'Mías', valor: a.mias, b: bb ? bb.mias : 0 },
      { nombre: 'Cuenta de la casa', valor: a.casa, b: bb ? bb.casa : 0, color: 'var(--c-acento-trazo)' },
    ]);
  }
  el.innerHTML = `${selectorAmbito()}${filtros}
    ${ahora}
    <div class="tarjeta"><h2>Cobros ${enP}${B ? ' y ' + estComp : ''}</h2>
      <div class="kpis" style="margin-bottom:6px">${kpis}</div>
      <div class="columnas ${estMes !== null ? 'con-sel' : ''}">${columnas}</div>
      <div class="leyenda">${leyenda}</div>
      ${detalle || '<p class="peq suave" style="margin:8px 0 0">Toca un mes para filtrar por él. Calculado con los precios y estados guardados.</p>'}
    </div>
    ${comparativa}
    ${tarjCasa}
    ${tarjeta('Por frecuencia ' + enP, barrasFrec)}
    ${tarjeta('Lo que más has pagado ' + enP, filasDe(A1.porSub, B && B.porSub, nomSub).slice(0, 6))}
    ${tarjeta('Por tipo ' + enP, filasDe(A1.porCat, B && B.porCat, nomCat))}
    ${hayEnt ? tarjeta('Por entidad ' + enP, filasDe(A1.porEnt, B && B.porEnt, k => k || 'Sin entidad')) : ''}
    ${tarjeta('Por forma de pago ' + enP, filasDe(A1.porMet, B && B.porMet, k => (metodo(k) || { nombre: 'Sin indicar' }).nombre))}
    ${A1.puntuales.length ? `<div class="tarjeta"><h2>Pagos puntuales ${enP}</h2>
      <p style="margin:0 0 10px"><b>${euros(totalPuntual)}</b> en ${A1.puntuales.length} ${A1.puntuales.length === 1 ? 'pago' : 'pagos'}${A1.puntuales.some(x => x.alta > hoy) ? ' (incluye los previstos)' : ''}.</p>
      ${barras(Object.entries(porEntPuntual).sort((x, z) => z[1] - x[1]).map(([k, v]) => ({ nombre: k, valor: v, color: frecColor('unico') })), euros)}</div>` : ''}
    <div class="tarjeta"><h2>Bajas ${enP}</h2>
      ${A1.bajas.length ? `<p style="margin:0 0 10px">${A1.bajas.length} ${A1.bajas.length === 1 ? 'baja' : 'bajas'}: te ahorran <b>${euros(ahorroMes)}</b> al mes (${eurosRedondo(ahorroMes * 12)} al año)${ahorrado > 0 ? '. Ahorrado hasta hoy: ' + euros(ahorrado) : ''}.</p>${barras(A1.bajas.map(x => ({ nombre: x.nombre, valor: S.mensual(x) })), v => euros(v) + '/mes')}`
        : `<p class="peq suave" style="margin:0">No te diste de baja de nada ${enP}.</p>`}
    </div>
    <div class="tarjeta"><h2>Cambios de precio ${enP}</h2>
      ${A1.cambios.length ? `<ul class="historial">${A1.cambios.map(c => { const pct = c.de ? (c.a - c.de) / c.de * 100 : 0; return `<li><span>${esc(c.s.nombre)}<br><span class="peq suave">${F.ddmmaaaa(c.fecha)}</span></span><span style="text-align:right">${euros(c.de)} → ${euros(c.a)}<br><span class="peq ${pct >= 0 ? 'sube' : 'baja'}">${pct >= 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')} %</span></span></li>`; }).join('')}</ul>`
        : `<p class="peq suave" style="margin:0">Sin cambios de precio ${enP}.</p>`}
    </div>`;
  enlazarAmbito(el, renderEstadisticas);
  $('#f-año', el).onchange = e => { estAño = Number(e.target.value); renderEstadisticas(); };
  $('#f-mes', el).onchange = e => { estMes = e.target.value === '' ? null : Number(e.target.value); renderEstadisticas(); };
  if ($('#f-comp', el)) $('#f-comp', el).onchange = e => { estComp = e.target.value === '' ? null : Number(e.target.value); renderEstadisticas(); };
  $$('.columna', el).forEach(b => b.onclick = () => { const i = Number(b.dataset.mes); estMes = estMes === i ? null : i; renderEstadisticas(); });
  $$('.detalle-mes .cobro', el).forEach(b => b.onclick = () => ir('ficha', { id: b.dataset.id }));
}

/* ---------- Ajustes ---------- */
function interruptor(id, marcado) { return `<label class="interruptor"><input type="checkbox" id="${id}" ${marcado ? 'checked' : ''}><span></span></label>`; }
async function versionApp() {
  try { const k = (await caches.keys()).find(x => x.startsWith('suscripciones-')); return k ? k.replace('suscripciones-', '') : '—'; } catch (e) { return '—'; }
}
function textoEstadoSync() {
  if (!A.url) return '<span class="suave">Sin configurar. Los datos solo están en este móvil.</span>';
  const n = Sync.pendientes();
  if (!A.clave) return '<span class="mal">⚠ Falta la clave del script: sin ella no se envía nada.</span>';
  const ult = Number(A.ultimoEnvio || 0);
  if (A.error && n) return `<span class="mal">⚠ ${esc(A.error)} · ${n} pendiente${n > 1 ? 's' : ''}</span>`;
  return `<span class="ok">✔ ${n ? n + ' cambio' + (n > 1 ? 's' : '') + ' pendiente' + (n > 1 ? 's' : '') : 'Todo enviado'}</span>${ult ? `<span class="suave"> · último envío: ${new Date(ult).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>` : ''}`;
}
function renderAjustes() {
  const el = $('#p-ajustes');
  el.innerHTML = Seguridad.tarjetaAjustes() + `
    <div class="tarjeta"><h2>General</h2>
      <div class="opcion"><span>${ico('palette', 'oi')}Tema</span><select id="a-tema"><option value="auto">Automático</option><option value="claro">Claro</option><option value="oscuro">Oscuro</option></select></div>
      <div class="opcion"><span>${ico('bell', 'oi')}<span>Avisar con antelación<br><span class="peq suave">Fin de pruebas, cobros anuales…</span></span></span><select id="a-dias"><option value="3">3 días</option><option value="7">7 días</option><option value="14">14 días</option><option value="30">30 días</option></select></div>
      <button class="opcion" id="a-cat"><span>${ico('tag', 'oi')}Tipos</span><span class="suave">${D.categorias.length} ${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="a-met"><span>${ico('credit-card', 'oi')}Formas de pago</span><span class="suave">${D.metodos.length} ${ico('caret-right', 'm')}</span></button>
    </div>
    <div class="tarjeta"><h2>Copia en Drive (hoja de Google)</h2>
      <div class="campo"><label for="a-url">URL del script (termina en /exec)</label><input id="a-url" type="url" value="${esc(A.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></div>
      <div class="campo"><label for="a-clave">Clave del script (obligatoria, la de <code>CLAVE</code> en Codigo.gs)</label><input id="a-clave" type="password" value="${esc(A.clave)}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="opcion"><span>${ico('arrows-clockwise', 'oi')}Enviar los cambios automáticamente</span>${interruptor('a-auto', A.auto)}</div>
      <div class="botones" style="margin-top:8px"><button class="btn" id="a-probar">${ico('check', 'm')}Probar</button><button class="btn" id="a-enviar">${ico('cloud-arrow-up', 'm')}Enviar todo</button></div>
      <button class="btn ancho" id="a-restaurar" style="margin-top:8px">${ico('download-simple', 'm')}Restaurar desde Drive</button>
      <div class="estado-sync" id="a-estado">${textoEstadoSync()}</div>
      <p class="peq suave">El móvil manda: la hoja es una copia. Lo que cambies a mano en la hoja no vuelve al móvil. <a href="#" id="a-ayuda-drive">Cómo preparar la hoja</a></p>
    </div>
    <div class="tarjeta"><h2>Datos</h2>
      <button class="opcion" id="a-csv-imp"><span>${ico('file-csv', 'oi')}<span>Importar CSV (Notion)<br><span class="peq suave">Añade las nuevas y actualiza las que se llamen igual</span></span></span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="a-csv-exp"><span>${ico('upload-simple', 'oi')}<span>Exportar CSV</span></span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="a-exportar"><span>${ico('database', 'oi')}<span>Exportar copia completa (JSON)</span></span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="a-importar"><span>${ico('download-simple', 'oi')}<span>Importar copia completa (JSON)</span></span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <button class="opcion" id="a-borrar"><span>${ico('trash', 'oi')}Borrar los datos de este móvil</span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <input type="file" id="a-archivo" accept="application/json,.json" hidden>
      <input type="file" id="a-archivo-csv" accept=".csv,text/csv,text/plain" hidden>
    </div>
    <div class="tarjeta">
      <button class="opcion" id="a-ayuda"><span>${ico('question', 'oi')}<span>Ayuda</span></span><span class="suave">${ico('caret-right', 'm')}</span></button>
      <div class="opcion"><span>${ico('info', 'oi')}Versión</span><span class="suave" id="a-version">…</span></div>
    </div>`;
  $('#a-tema').value = temaActual();
  Seguridad.enlazarAjustes();
  $('#a-dias').value = String(A.diasAviso);
  versionApp().then(v => { if ($('#a-version')) $('#a-version').textContent = v; });
  $('#a-tema').onchange = e => { localStorage.setItem(CLAVE_TEMA, e.target.value); aplicarTema(); };
  $('#a-dias').onchange = e => { A.diasAviso = Number(e.target.value); guardarAjustes(); };
  $('#a-cat').onclick = () => ir('listas', { tipo: 'categorias' });
  $('#a-met').onclick = () => ir('listas', { tipo: 'metodos' });
  const leerDrive = () => {
    const url = $('#a-url').value.trim(), clave = $('#a-clave').value.trim();
    const cambioUrl = url !== A.url;
    if (url !== A.url || clave !== A.clave) A.error = '';
    A.url = url; A.clave = clave; guardarAjustes(); pintarNube();
    if ($('#a-estado')) $('#a-estado').innerHTML = textoEstadoSync();
    return cambioUrl;
  };
  $('#a-url').onchange = async () => {
    const cambio = leerDrive();
    if (cambio && A.url && !A.clave) { toast('Pon también la clave del script'); return; }
    if (cambio && A.url && !subs().length) {
      if (await confirmar('¿Restaurar desde Drive?', 'Este móvil no tiene suscripciones. ¿Quieres traer las que haya en la hoja?', 'Restaurar')) restaurar();
    } else if (cambio && A.url && subs().length) {
      if (await confirmar('¿Enviar todo a la hoja?', 'Para que la hoja tenga todas las suscripciones de este móvil.', 'Enviar')) enviarAhora(false, true);
    }
  };
  $('#a-clave').onchange = () => { leerDrive(); if (A.clave && A.clave.length < 16) toast('La clave tiene que tener al menos 16 caracteres, como en el script', 3500); };
  $('#a-auto').onchange = e => { A.auto = e.target.checked; guardarAjustes(); programarEnvio(); };
  $('#a-probar').onclick = async () => {
    leerDrive();
    if (!A.url) { toast('Pon primero la URL del script'); return; }
    if (!A.clave) { toast('Pon la clave del script'); return; }
    const est = $('#a-estado');
    est.innerHTML = '<span class="suave">Probando…</span>';
    try { const r = await Sync.probar({ url: A.url, clave: A.clave }); est.innerHTML = `<span class="ok">✔ Conectado con «${esc(r.hoja || 'la hoja')}» · ${r.filas || 0} filas${r.cripto ? ' · hoja cifrada' : ''}</span>${r.antigua ? `<br><span class="mal">⚠ La hoja conserva ${r.antigua} filas sin cifrar de la versión anterior (pestaña «suscripciones»). Mejor usa una hoja nueva.</span>` : ''}`; }
    catch (e) { est.innerHTML = `<span class="mal">✖ ${esc(mensajeError(e))}</span>`; }
  };
  $('#a-enviar').onclick = () => { leerDrive(); enviarAhora(false, true); };
  $('#a-restaurar').onclick = () => { leerDrive(); restaurar(); };
  $('#a-ayuda-drive').onclick = e => { e.preventDefault(); ir('ayuda', { ancla: 'drive' }); };
  $('#a-ayuda').onclick = () => ir('ayuda', {});
  $('#a-exportar').onclick = exportar;
  $('#a-importar').onclick = () => $('#a-archivo').click();
  $('#a-archivo').onchange = importar;
  $('#a-csv-imp').onclick = () => $('#a-archivo-csv').click();
  $('#a-archivo-csv').onchange = importarCSV;
  $('#a-csv-exp').onclick = exportarCSV;
  $('#a-borrar').onclick = async () => {
    if (!await confirmar('¿Borrar los datos de este móvil?', 'Se borran todas las suscripciones, ajustes, el PIN y las claves de este móvil. La hoja de Google no se toca.' + (Seguridad.cifrado() ? ' Para recuperar los datos desde la hoja hará falta tu frase de cifrado.' : ''), 'Borrar todo', true)) return;
    await Almacen.esperar();
    Almacen.borrarTodo();
    location.reload();
  };
}

/* Listas editables: categorías y formas de pago */
function renderListas({ tipo }) {
  const el = $('#p-listas');
  const esCat = tipo === 'categorias';
  $('#titulo').textContent = esCat ? 'Tipos' : 'Formas de pago';
  const lista = D[tipo];
  const campo = esCat ? 'categoria' : 'metodo';
  const usos = id => subs().filter(s => s[campo] === id).length;
  el.innerHTML = `<div class="tarjeta">${lista.map((x, i) => `
    <div class="fila-lista">${esCat ? `<span class="ico">${esc(x.icono)}</span>` : ''}<span class="nom">${esc(x.nombre)}<br><span class="peq suave">${usos(x.id) || 'Ninguna'} ${usos(x.id) === 1 ? 'suscripción' : 'suscripciones'}</span></span>
      <button data-sub="${i}" ${i === 0 ? 'disabled style="opacity:.3"' : ''} aria-label="Subir">${ico('arrow-up', 'm')}</button>
      <button data-ed="${i}" aria-label="Editar">${ico('pencil-simple', 'm')}</button><button data-del="${i}" aria-label="Borrar">${ico('trash', 'm')}</button></div>`).join('')}</div>
    <button class="btn prim ancho" id="l-nueva">${ico('plus')}${esCat ? 'Nuevo tipo' : 'Nueva forma de pago'}</button>`;
  const editar = async (x) => {
    const r = await dialogo({
      titulo: x ? 'Editar' : (esCat ? 'Nuevo tipo' : 'Nueva forma de pago'),
      html: `<div class="dlg-campo"><label>Nombre</label><input name="nombre" value="${esc(x ? x.nombre : '')}" required maxlength="40"></div>` +
        (esCat ? `<div class="dlg-campo"><label>Icono (un emoji)</label><input name="icono" value="${esc(x ? x.icono : '📦')}" maxlength="4" required style="width:90px;text-align:center;font-size:1.3rem"></div>` : ''),
      botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Guardar', clase: 'prim' }],
      validar: d => !d.nombre.trim() ? 'Falta el nombre.' : '',
    });
    if (r.boton !== 'ok') return;
    if (x) { x.nombre = r.datos.nombre.trim(); if (esCat) x.icono = r.datos.icono.trim() || '📦'; }
    else lista.push(Object.assign({ id: (esCat ? 'c-' : 'm-') + Date.now().toString(36), nombre: r.datos.nombre.trim() }, esCat ? { icono: r.datos.icono.trim() || '📦' } : {}));
    tocarListas();
    // en la hoja, las filas muestran el nombre: se reenvían las afectadas
    if (x) subs().filter(s => s[campo] === x.id).forEach(s => Sync.marcar(s.id));
    renderListas({ tipo });
  };
  $$('[data-ed]', el).forEach(b => b.onclick = () => editar(lista[Number(b.dataset.ed)]));
  $$('[data-sub]', el).forEach(b => b.onclick = () => { const i = Number(b.dataset.sub); [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]]; tocarListas(); renderListas({ tipo }); });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const x = lista[Number(b.dataset.del)];
    const n = usos(x.id);
    if (lista.length === 1) { toast('Tiene que quedar al menos una'); return; }
    if (n) {
      const otras = lista.filter(y => y !== x);
      const r = await dialogo({
        titulo: '¿Borrar «' + x.nombre + '»?',
        texto: 'La usan ' + n + (n === 1 ? ' suscripción' : ' suscripciones') + '. ¿A cuál las paso?',
        html: `<div class="dlg-campo"><select name="destino">${otras.map(y => `<option value="${y.id}">${esc((y.icono ? y.icono + ' ' : '') + y.nombre)}</option>`).join('')}</select></div>`,
        botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Borrar', clase: 'prim' }],
      });
      if (r.boton !== 'ok') return;
      subs().filter(s => s[campo] === x.id).forEach(s => { s[campo] = r.datos.destino; tocar(s); });
    } else if (!await confirmar('¿Borrar «' + x.nombre + '»?', '', 'Borrar')) return;
    lista.splice(lista.indexOf(x), 1);
    tocarListas();
    renderListas({ tipo });
  });
  $('#l-nueva').onclick = () => editar(null);
}

function descargar(texto, nombre, tipo) {
  const blob = new Blob([texto], { type: tipo });
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace); enlace.click(); enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 5000);
}
async function exportar() {
  const datos = { subs: D.subs, categorias: D.categorias, metodos: D.metodos };
  let copia;
  if (Seguridad.cifrado()) {
    const r = await dialogo({
      titulo: 'Exportar copia', texto: 'La copia cifrada solo se abre con tu frase de cifrado.', columna: true,
      botones: [{ id: 'cifrada', txt: 'Copia cifrada (recomendada)', clase: 'prim' }, { id: 'clara', txt: 'Copia sin cifrar' }, { id: 'cancelar', txt: 'Cancelar' }],
    });
    if (!r.boton) return;
    if (r.boton === 'clara' && !await confirmar('¿Copia sin cifrar?', 'Cualquiera que tenga el archivo podrá leer todas tus suscripciones. Guárdalo en un sitio seguro y bórralo cuando ya no lo necesites.', 'Exportar sin cifrar', true)) return;
    copia = r.boton === 'cifrada'
      ? { app: 'suscripciones', version: 2, fecha: new Date().toISOString(), cifrado: true, sobre: Seguridad.sobreFrase(), c: await Cripto.cifrar(Almacen.dek, datos, 'copia') }
      : Object.assign({ app: 'suscripciones', version: 1, fecha: new Date().toISOString() }, datos);
  } else copia = Object.assign({ app: 'suscripciones', version: 1, fecha: new Date().toISOString() }, datos);
  descargar(JSON.stringify(copia, null, 1), 'suscripciones-' + F.hoy() + (copia.cifrado ? '-cifrada' : '') + '.json', 'application/json');
  toast('Copia descargada');
}
async function importar(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let j;
  try { j = JSON.parse(await f.text()); } catch (err) { toast('El archivo no es una copia válida'); return; }
  if (!j || j.app !== 'suscripciones') { toast('El archivo no es una copia de esta app'); return; }
  if (j.cifrado) {
    const r = await dialogo({
      titulo: 'Copia cifrada', texto: 'Escribe la frase de cifrado con la que se hizo la copia.',
      html: '<div class="dlg-campo"><label>Frase de cifrado</label><input type="password" name="frase" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>',
      botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Abrir', clase: 'prim' }],
    });
    if (r.boton !== 'ok') return;
    try {
      const dek = await Cripto.abrir(j.sobre, r.datos.frase.trim(), false);
      j = Object.assign({ app: 'suscripciones' }, await Cripto.descifrar(dek, j.c, 'copia'));
    } catch (err) { toast('La frase no es correcta o la copia está dañada'); return; }
  }
  if (typeof j.subs !== 'object' || !j.subs) { toast('El archivo no es una copia de esta app'); return; }
  const nuevo = limpiarDatos({ subs: j.subs, categorias: j.categorias, metodos: j.metodos });
  const n = Object.keys(nuevo.subs).length;
  if (!await confirmar('¿Importar la copia?', 'Tiene ' + n + ' suscripciones. Sustituye todo lo que hay en este móvil.', 'Importar', true)) return;
  D.subs = nuevo.subs; D.categorias = nuevo.categorias; D.metodos = nuevo.metodos;
  guardarDatos();
  Sync.vaciar();
  Object.keys(D.subs).forEach(id => Sync.marcar(id));
  Sync.marcarListas();
  ponerAlDia();
  programarEnvio(); pintarNube();
  toast('Copia importada');
  irTab('inicio');
}

/* ---------- CSV ---------- */
async function exportarCSV() {
  if (Seguridad.cifrado() && !await confirmar('El CSV sale sin cifrar', 'Cualquiera que tenga el archivo podrá leer tus suscripciones. Guárdalo en un sitio seguro y bórralo cuando lo hayas importado en Notion.', 'Exportar')) return;
  descargar(CSV.exportar(subs(), D.categorias, F.hoy()), 'suscripciones-' + F.hoy() + '.csv', 'text/csv;charset=utf-8');
  toast('CSV descargado (' + subs().length + ')');
}
async function importarCSV(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const hoy = F.hoy();
  let r;
  try { r = CSV.analizar(await f.text(), { subs: D.subs, categorias: D.categorias, hoy }); }
  catch (err) { toast('✖ ' + err.message, 4500); return; }
  const total = r.nuevas.length + r.cambios.length;
  const lista = (titulo, items) => items.length ? `<div><b>${titulo}</b><ul class="peq" style="margin:4px 0 0;padding-left:18px">${items.join('')}</ul></div>` : '';
  const html =
    lista(`Nuevas (${r.nuevas.length})`, r.nuevas.map(n => `<li>${esc(n.datos.nombre)}${n.datos.entidad ? ' · ' + esc(n.datos.entidad) : ''} · ${euros(n.datos.importe)} ${esc(P.sufijo(n.datos.n, n.datos.unidad))} · ${n.datos.estado === 'puntual' ? 'pago del ' + (F.ddmmaaaa(n.datos.alta) || 'hoy') : ESTADOS[n.datos.estado].nombre}</li>`)) +
    lista(`Se actualizan (${r.cambios.length})`, r.cambios.map(c => `<li>${esc(c.nombre)}: ${c.lista.map(esc).join('; ')}</li>`)) +
    (r.iguales.length ? `<p class="peq suave">Sin cambios: ${r.iguales.length}</p>` : '') +
    (r.tiposNuevos.length ? `<p class="peq">Tipos nuevos: ${r.tiposNuevos.map(t => esc(t.icono + ' ' + t.nombre)).join(', ')}</p>` : '') +
    lista('Avisos', r.avisos.map(a => `<li>${esc(a)}</li>`));
  if (!total) {
    await dialogo({ titulo: 'Nada que importar', html: html || '<p>El archivo no tiene filas.</p>', botones: [{ id: 'ok', txt: 'Aceptar', clase: 'prim' }] });
    return;
  }
  const res = await dialogo({ titulo: 'Importar ' + f.name, html, foco: false, botones: [{ id: 'cancelar', txt: 'Cancelar' }, { id: 'ok', txt: 'Importar ' + total, clase: 'prim' }] });
  if (res.boton !== 'ok') return;
  if (r.tiposNuevos.length) { D.categorias.push(...r.tiposNuevos); limpiarDatos(D); tocarListas(); }
  for (const n of r.nuevas) tocar(CSV.crear(n.datos, hoy));
  for (const c of r.cambios) if (D.subs[c.id]) tocar(CSV.actualizar(D.subs[c.id], c.datos, hoy));
  toast('Importado: ' + r.nuevas.length + (r.nuevas.length === 1 ? ' nueva, ' : ' nuevas, ') + r.cambios.length + (r.cambios.length === 1 ? ' actualizada' : ' actualizadas'), 3500);
  filtro.estado = 'todas';
  irTab('lista');
}

/* ---------- Copia en Drive ---------- */
let envioT;
function contexto() { return { url: A.url, clave: A.clave, subs: D.subs, categorias: D.categorias, metodos: D.metodos }; }
function programarEnvio() {
  clearTimeout(envioT);
  if (A.url && A.clave && A.auto && navigator.onLine !== false) envioT = setTimeout(() => enviarAhora(true), 4000);
}
function mensajeError(e) {
  const m = String(e && e.message || e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return navigator.onLine === false ? 'Sin conexión' : 'No se puede conectar con el script';
  if (/Falta la CLAVE en el script/.test(m)) return 'El script no tiene clave: ábrelo, escribe en CLAVE una frase de 16 caracteres o más, guarda y publica una versión nueva de la implementación';
  if (/Clave incorrecta/.test(m)) return 'Clave incorrecta: tiene que ser la misma que CLAVE en el script';
  if (/Bloqueado por intentos/.test(m)) return 'El script está bloqueado 15 minutos por demasiadas claves incorrectas';
  return m;
}
async function enviarAhora(silencioso, todo, keepalive) {
  if (!A.url) { if (!silencioso) { toast('Configura la copia en Drive en Ajustes'); } return; }
  if (!A.clave) { if (!silencioso) toast('Falta la clave del script (Ajustes → Copia en Drive)'); return; }
  const nube = $('#btnNube');
  nube.classList.add('enviando');
  try {
    await Seguridad.asegurarHoja();
    const r = await Sync.enviar(contexto(), { todo, keepalive });
    A.error = ''; if (r.enviados) A.ultimoEnvio = Date.now(); guardarAjustes();
    if (!silencioso) toast(r.enviados ? 'Enviado a Drive (' + r.enviados + ')' : 'Todo estaba enviado');
  } catch (e) {
    A.error = mensajeError(e); guardarAjustes();
    if (!silencioso) toast('✖ ' + A.error, 4000);
  } finally {
    nube.classList.remove('enviando');
    pintarNube();
    if ($('#a-estado')) $('#a-estado').innerHTML = textoEstadoSync();
  }
}
function pintarNube() {
  const b = $('#btnNube');
  b.hidden = !A.url;
  const n = Sync.pendientes();
  $('#numPendientes').textContent = n ? n : '';
  $('#icoNube').innerHTML = ico(A.error && n ? 'cloud-x' : n ? 'cloud-arrow-up' : 'cloud-check');
  b.classList.toggle('error', !!(A.error && n));
  b.title = n ? n + ' cambios sin enviar' : 'Todo enviado';
}
$('#btnNube').addEventListener('click', () => enviarAhora(false));

async function restaurar() {
  if (!A.url) { toast('Pon primero la URL del script'); return; }
  if (!A.clave) { toast('Pon la clave del script'); return; }
  if (subs().length && !await confirmar('¿Restaurar desde Drive?', 'Se sustituye todo lo de este móvil por lo que hay en la hoja.', 'Restaurar', true)) return;
  try {
    const sobre = await Sync.leerCripto(contexto());
    if (sobre && !Seguridad.cifrado()) { if (!await Seguridad.unirseConFrase(sobre)) return; }
    toast('Leyendo la hoja…', 8000);
    await restaurarDe(await Sync.leer(contexto(), Almacen.dek));
  } catch (e) { toast('✖ ' + mensajeError(e), 4500); }
  pintarNube();
}
/* Sustituye los datos del móvil por los leídos de la hoja */
async function restaurarDe(r) {
  const nuevo = limpiarDatos({ subs: r.subs, categorias: r.listas && r.listas.categorias, metodos: r.listas && r.listas.metodos });
  D.subs = nuevo.subs;
  if (r.listas) { D.categorias = nuevo.categorias; D.metodos = nuevo.metodos; }
  guardarDatos();
  Sync.vaciar();
  A.error = ''; guardarAjustes();
  ponerAlDia();
  toast('Restauradas ' + Object.keys(D.subs).length + ' suscripciones');
  irTab('inicio');
  if (r.enClaro && Seguridad.cifrado()) {
    const c = await confirmar('Hay datos sin cifrar en la hoja', 'La hoja tenía ' + r.enClaro + ' filas sin cifrar (de una versión anterior). ¿Las envío ahora cifradas? Después, lo más seguro es pasar a una hoja nueva y borrar la antigua.', 'Cifrarlas');
    if (c) { Object.keys(D.subs).forEach(id => Sync.marcar(id)); Sync.marcarListas(); await enviarAhora(false, true); }
  }
}

/* ---------- Ayuda ---------- */
function renderAyuda({ ancla }) {
  $('#p-ayuda').innerHTML = `<div class="tarjeta ayuda-texto">
    <h3 style="margin-top:0">Para qué sirve</h3>
    <p>Para tener a la vista todas las suscripciones: cuánto cuestan, cuándo se cobran y en qué estado están. No se conecta con el banco: los datos los pones tú.</p>
    <h3>Estados</h3>
    <ul>
      <li><b class="e-activa">Activa</b>: se cobra. El próximo cobro avanza solo cuando pasa la fecha.</li>
      <li><b class="e-prueba">En prueba</b>: gratis hasta una fecha. Ese día pasa sola a «Activa», salvo que la canceles antes.</li>
      <li><b class="e-pausada">Pausada</b>: no se cobra. Si pones fecha de reanudación, ese día vuelve a «Activa».</li>
      <li><b class="e-cancelada">Cancelada</b>: ya te has dado de baja, pero sigues teniendo acceso hasta una fecha. Ese día pasa sola a «Finalizada».</li>
      <li><b class="e-finalizada">Finalizada</b>: terminada. Se guarda para el historial y para calcular lo que ahorras.</li>
    </ul>
    <p>Los estados se cambian desde la ficha de cada suscripción. Cada cambio se apunta en su historial.</p>
    <h3>Suscripciones de la casa</h3>
    <p>Si una suscripción se paga con la cuenta compartida de la casa, activa «Se paga con la cuenta de la casa» al editarla. Entonces aparece arriba del inicio, de la lista y de las estadísticas el selector <b>Todas / Mías / Casa</b>: con «Casa» ves solo lo que gasta la cuenta compartida; con «Mías», solo lo tuyo. Se cuenta el importe entero, sin repartir.</p>
    <h3>Meses y comparativas</h3>
    <p>En el inicio, los cobros de los próximos 30 días o de cualquier mes del año. En Estadísticas puedes elegir un mes (o tocar su barra) y comparar con otro año: la segunda barra, más fina, es la del otro año.</p>
    <h3>Pagos puntuales</h3>
    <p>Para donaciones y otros pagos que no se repiten: elige «Puntual» en la frecuencia y pon la fecha del pago. No tienen estados ni cuentan en el gasto «al mes»; sí cuentan en «Cobros por mes» y en «Pagos puntuales» de las estadísticas. Se ven en su propio filtro de la lista. En el CSV, la frecuencia es «Puntual».</p>
    <h3>Precios</h3>
    <p>Si sube (o baja) el precio, usa «Cambio de precio» en la ficha e indica desde cuándo. Así los gastos pasados se calculan con el precio de cada momento. Si cambias el importe desde «Editar», la app te pregunta si es un cambio de precio o una corrección.</p>
    <p>El gasto «al mes» de las anuales, trimestrales o semanales es el equivalente: una anual de 120 € cuenta como 10 € al mes.</p>
    <h3>Importar y exportar CSV (Notion)</h3>
    <p>En Ajustes → Datos. El CSV lleva las columnas <code>Nombre</code>, <code>Cancelación</code>, <code>Cantidad</code>, <code>Date</code> (fecha de alta), <code>Días de suscripción</code>, <code>Entidad</code>, <code>Estado</code>, <code>Frecuencia</code> y <code>Tipo</code>. «Días de suscripción» no se importa: la app lo calcula.</p>
    <ul>
      <li>Antes de importar se ve qué suscripciones son nuevas, cuáles cambian y los avisos.</li>
      <li>Las que se llaman igual que una que ya existe se actualizan (sin distinguir tildes ni mayúsculas). Si cambia la cantidad, se apunta como cambio de precio desde hoy. Lo que no está en el CSV (icono, color, notas, enlace…) se conserva.</li>
      <li>Estado: «Activo», «Pausado», «En prueba» o «Cancelado». Con fecha de cancelación futura queda «Cancelada» con acceso hasta ese día; con fecha pasada, «Finalizada». «Cancelado» sin fecha se toma como terminada hoy.</li>
      <li>Frecuencia: Mensual, Anual, Trimestral, Semestral, Semanal… o «Cada N meses». «Puntual» para pagos que no se repiten (el estado se ignora y «Date» es la fecha del pago; al exportar, su estado sale como «Pagado»).</li>
      <li>Los tipos que no existan se crean solos.</li>
    </ul>
    <p>Al exportar sale un CSV con esas mismas columnas, que se puede importar en Notion o volver a cargar aquí.</p>
    <h3>Cálculos aproximados</h3>
    <p>«Pagado», «Cobros por mes» y el ahorro se calculan con las fechas, los precios y los estados guardados. Son una estimación, no un extracto del banco.</p>
    <h3>Seguridad: cifrado y PIN</h3>
    <p>En Ajustes → Seguridad puedes activar el cifrado. Eliges una <b>frase de cifrado</b> (16 caracteres o más) y un <b>PIN</b> de 6 cifras:</p>
    <ul>
      <li>Los datos de este móvil y los de la hoja de Google se guardan cifrados. Ni Google ni nadie con la URL del script puede leerlos.</li>
      <li>La app pide el PIN al abrirla y tras 5 minutos fuera de ella. También puedes desbloquearla con la huella, si el móvil lo permite.</li>
      <li>Con 5 PIN incorrectos, o con «¿Olvidaste el PIN?», se pide la frase y eliges un PIN nuevo.</li>
      <li>En un móvil nuevo, al restaurar desde Drive se pide la frase.</li>
      <li><b>Si olvidas la frase, nadie puede recuperar los datos.</b> Guárdala en un gestor de contraseñas o en papel.</li>
    </ul>
    <h3 id="ayuda-drive">Copia en Drive</h3>
    <ol>
      <li>Crea una hoja de cálculo nueva en Google Drive.</li>
      <li>Menú <b>Extensiones → Apps Script</b>. Borra lo que haya y pega el contenido de <code>Codigo.gs</code>. Escribe en <code>CLAVE</code> una frase de 20 caracteres o más que no uses en otro sitio (no la frase de cifrado). Guarda.</li>
      <li>Elige la función <b>preparar</b> y pulsa <b>Ejecutar</b>: crea las pestañas y pide los permisos.</li>
      <li><b>Implementar → Nueva implementación</b> → tipo «Aplicación web». Ejecutar como: <b>Yo</b>. Quién tiene acceso: <b>Cualquier usuario</b>.</li>
      <li>Copia la URL que termina en <code>/exec</code> y pégala en Ajustes → Copia en Drive, con la misma clave. Pulsa «Probar».</li>
    </ol>
    <p>La pestaña <code>datos</code> solo guarda textos que abre la app (cifrados, si has activado el cifrado). No la edites a mano. Tras 10 claves incorrectas, el script se bloquea 15 minutos.</p>
    <p>Los cambios se envían a los 4 segundos, al abrir la app, al volver la conexión y al salir. El número junto a la nube son los cambios pendientes; tócala para enviarlos ya.</p>
    <p>En un móvil nuevo: instala la app, pon la URL y la clave y pulsa «Restaurar desde Drive».</p>
    <h3>Instalar en el móvil</h3>
    <p>Abre la página en Chrome y elige <b>⋮ → Instalar aplicación</b>. Funciona sin conexión.</p>
  </div>`;
  if (ancla === 'drive') setTimeout(() => { const h = $('#ayuda-drive'); if (h) $('#contenido').scrollTop = h.offsetTop - 70; }, 30);
}

/* ---------- Arranque ---------- */
function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  const habiaControlador = !!navigator.serviceWorker.controller;
  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador || recargando) return;
    if (actual().p === 'editor' && editorSucio()) return; // no perder lo que se está escribiendo
    recargando = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
}
function iniciar() {
  ponerAlDia();
  history.replaceState({ base: 1 }, '');
  mostrar();
  pintarNube();
  if (A.url && Sync.pendientes()) setTimeout(() => enviarAhora(true), 1500);
  window.addEventListener('online', () => { if (A.url && Sync.pendientes()) enviarAhora(true); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (A.url && A.clave && A.auto && Sync.pendientes()) { clearTimeout(envioT); enviarAhora(true, false, true); }
    } else {
      const antes = JSON.stringify(D.subs);
      ponerAlDia();
      if (JSON.stringify(D.subs) !== antes || actual().p === 'inicio') { if (!['editor', 'cifrado'].includes(actual().p)) mostrar(); }
    }
  });
  // Al cambiar de día con la app abierta
  let dia = F.hoy();
  setInterval(() => { if (F.hoy() !== dia) { dia = F.hoy(); ponerAlDia(); if (!['editor', 'cifrado'].includes(actual().p)) mostrar(); } }, 60000);
}
function pintarIconosFijos() {
  $$('[data-ico]').forEach(e => { e.innerHTML = ico(e.dataset.ico); });
  $('#btnAtras').innerHTML = ico('caret-left');
  $('#fab').innerHTML = ico('plus');
  $('#icoBuscar').innerHTML = ico('magnifying-glass', 'm');
}
async function arrancar() {
  pintarIconosFijos();
  aplicarTema();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicarTema);
  registrarSW();
  Seguridad.vigilarBloqueo();
  if (Seguridad.cifrado()) await Seguridad.pedirDesbloqueo();
  await cargar();
  iniciar();
  setTimeout(() => Seguridad.ofrecerActivar(), 600);
}
arrancar();
