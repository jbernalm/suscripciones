'use strict';
/* Modelo: fechas, periodicidad, importes, estados y cálculos de cobros. Sin dependencias del DOM. */

const ESTADOS = {
  activa:     { nombre: 'Activa',      plural: 'Activas',      clase: 'e-activa' },
  prueba:     { nombre: 'En prueba',   plural: 'En prueba',    clase: 'e-prueba' },
  pausada:    { nombre: 'Pausada',     plural: 'Pausadas',     clase: 'e-pausada' },
  cancelada:  { nombre: 'Cancelada',   plural: 'Canceladas',   clase: 'e-cancelada' },
  finalizada: { nombre: 'Finalizada',  plural: 'Finalizadas',  clase: 'e-finalizada' },
  puntual:    { nombre: 'Puntual',     plural: 'Puntuales',    clase: 'e-puntual' },
};
const ORDEN_ESTADOS = ['activa', 'prueba', 'pausada', 'cancelada', 'finalizada', 'puntual'];
/* Estados de una suscripción periódica (los pagos puntuales no tienen) */
const ESTADOS_PERIODICOS = ['activa', 'prueba', 'pausada', 'cancelada', 'finalizada'];

const CATEGORIAS_INICIALES = [
  { id: 'c-video', nombre: 'Vídeo y series', icono: '📺' },
  { id: 'c-musica', nombre: 'Música y audio', icono: '🎧' },
  { id: 'c-software', nombre: 'Software y nube', icono: '☁️' },
  { id: 'c-prensa', nombre: 'Prensa y lectura', icono: '📰' },
  { id: 'c-deporte', nombre: 'Deporte y salud', icono: '🏋️' },
  { id: 'c-juegos', nombre: 'Juegos', icono: '🎮' },
  { id: 'c-telefonia', nombre: 'Telefonía e internet', icono: '📶' },
  { id: 'c-hogar', nombre: 'Hogar y seguros', icono: '🏠' },
  { id: 'c-formacion', nombre: 'Formación', icono: '🎓' },
  { id: 'c-otros', nombre: 'Otros', icono: '📦' },
];
const METODOS_INICIALES = [
  { id: 'm-tarjeta', nombre: 'Tarjeta' },
  { id: 'm-banco', nombre: 'Domiciliación bancaria' },
  { id: 'm-paypal', nombre: 'PayPal' },
  { id: 'm-play', nombre: 'Google Play' },
  { id: 'm-apple', nombre: 'Apple' },
  { id: 'm-otro', nombre: 'Otro' },
];
/* Colores de la gama Casa Nostra (en el mismo orden que los de la v5, que se traducen al pintar) */
const COLORES = ['#5e6b4e', '#5f7480', '#7a5a3a', '#b0607a', '#a3361f', '#c0703a', '#e3a12c', '#8f9c73', '#4f8a86', '#8a857c'];
const ICONOS = ['📺', '🎬', '🎧', '🎵', '☁️', '💾', '📰', '📚', '🏋️', '🧘', '🎮', '📶', '📱', '🏠', '🛡️', '🎓', '🚗', '🍔', '🐾', '💡', '🔒', '✉️', '📦', '⭐'];

const F = {
  /* Fechas como texto AAAA-MM-DD, en hora local */
  iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },
  hoy() { return F.iso(new Date()); },
  fecha(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); },
  valida(iso) { return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso); },
  ddmmaaaa(iso) { if (!F.valida(iso)) return ''; const [y, m, d] = iso.split('-'); return d + '/' + m + '/' + y; },
  diasMes(y, m) { return new Date(y, m + 1, 0).getDate(); },
  sumarDias(iso, n) { const d = F.fecha(iso); d.setDate(d.getDate() + n); return F.iso(d); },
  sumarMeses(iso, n, ancla) {
    const [y, m, d] = iso.split('-').map(Number);
    const total = (y * 12 + (m - 1)) + n;
    const ny = Math.floor(total / 12), nm = total - ny * 12;
    const dia = Math.min(ancla || d, F.diasMes(ny, nm));
    return ny + '-' + String(nm + 1).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
  },
  dias(a, b) { return Math.round((F.fecha(b) - F.fecha(a)) / 86400000); },
  MESES: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  MESES_CORTOS: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  DIAS: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  DIAS_CORTOS: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
  corta(iso) { const d = F.fecha(iso); return d.getDate() + ' ' + F.MESES_CORTOS[d.getMonth()]; },
  larga(iso) { const d = F.fecha(iso); return d.getDate() + ' de ' + F.MESES[d.getMonth()] + ' de ' + d.getFullYear(); },
  /* «Hoy», «Mañana», «en 5 días», «hace 3 días» */
  relativa(iso, hoy) {
    const n = F.dias(hoy || F.hoy(), iso);
    if (n === 0) return 'hoy';
    if (n === 1) return 'mañana';
    if (n === -1) return 'ayer';
    if (n > 0) return 'en ' + n + ' días';
    return 'hace ' + (-n) + ' días';
  },
  conDia(iso, hoy) {
    const n = F.dias(hoy || F.hoy(), iso);
    if (n === 0) return 'Hoy';
    if (n === 1) return 'Mañana';
    const d = F.fecha(iso);
    return F.DIAS_CORTOS[d.getDay()] + ' ' + d.getDate() + ' ' + F.MESES_CORTOS[d.getMonth()];
  },
};

const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const EUR0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
function euros(n) { return EUR.format(Math.round((n || 0) * 100) / 100); }
function eurosRedondo(n) { return Math.abs(n) >= 1000 ? EUR0.format(n) : euros(n); }
function leerImporte(txt) {
  if (typeof txt === 'number') return txt;
  let s = String(txt || '').trim().replace(/\s|€/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function importeTexto(n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); }

const P = {
  /* Periodicidad: { n, unidad: 'semana' | 'mes' | 'año' | 'unico' } ('unico' = pago puntual) */
  nombre(n, u) {
    if (u === 'unico') return 'Puntual';
    if (n === 1) return { semana: 'Semanal', mes: 'Mensual', 'año': 'Anual' }[u];
    if (u === 'mes' && n === 2) return 'Bimestral';
    if (u === 'mes' && n === 3) return 'Trimestral';
    if (u === 'mes' && n === 6) return 'Semestral';
    if (u === 'semana' && n === 2) return 'Quincenal';
    return 'Cada ' + n + ' ' + { semana: 'semanas', mes: 'meses', 'año': 'años' }[u];
  },
  sufijo(n, u) {
    if (u === 'unico') return 'puntual';
    const nom = { semana: 'sem', mes: 'mes', 'año': 'año' }[u];
    if (n === 1) return '/' + nom;
    return '/' + n + ' ' + { semana: 'sem', mes: 'meses', 'año': 'años' }[u];
  },
  /* Equivalente mensual de un importe con esta periodicidad */
  mensual(importe, n, u) {
    if (u === 'unico') return 0;
    if (u === 'semana') return importe * 52 / 12 / n;
    if (u === 'año') return importe / (12 * n);
    return importe / n;
  },
  siguiente(iso, n, u, ancla) {
    if (u === 'unico') return '9999-12-31';
    if (u === 'semana') return F.sumarDias(iso, 7 * n);
    if (u === 'año') return F.sumarMeses(iso, 12 * n, ancla);
    return F.sumarMeses(iso, n, ancla);
  },
  anterior(iso, n, u, ancla) {
    if (u === 'unico') return '0000-01-01';
    if (u === 'semana') return F.sumarDias(iso, -7 * n);
    if (u === 'año') return F.sumarMeses(iso, -12 * n, ancla);
    return F.sumarMeses(iso, -n, ancla);
  },
};

const S = {
  /* Suscripción */
  nuevoId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
  precios(s) { return (s.precios || []).slice().sort((a, b) => a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0); },
  importe(s) { const p = S.precios(s); return p.length ? p[p.length - 1].importe : 0; },
  precioEn(s, iso) {
    const p = S.precios(s);
    let r = p.length ? p[0].importe : 0;
    for (const x of p) if (x.desde <= iso) r = x.importe;
    return r;
  },
  historial(s) { return (s.historial || []).slice().sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.t || 0) - (b.t || 0)); },
  estadoEn(s, iso) {
    const h = S.historial(s);
    if (!h.length) return s.estado;
    if (iso < h[0].fecha) return null; // aún no existía
    let r = h[0].estado;
    for (const x of h) if (x.fecha <= iso) r = x.estado;
    return r;
  },
  mensual(s) { return P.mensual(S.importe(s), s.n, s.unidad); },
  anual(s) { return S.mensual(s) * 12; },
  /* ¿Cuenta para el gasto actual? */
  pagando(s) { return s.estado === 'activa'; },
  cambiarEstado(s, estado, fecha, extra) {
    s.estado = estado;
    s.estadoDesde = fecha;
    s.historial = s.historial || [];
    s.historial.push(Object.assign({ fecha, estado, t: Date.now() }, extra || {}));
  },
  /* Pone al día la suscripción: cambios de estado programados y próximo cobro. Devuelve true si ha cambiado. */
  esPuntual(s) { return s.unidad === 'unico'; },
  /* Convierte en pago puntual (fecha = la del pago) */
  hacerPuntual(s, fecha, importe) {
    s.unidad = 'unico'; s.n = 1;
    s.estado = 'puntual'; s.estadoDesde = fecha; s.alta = fecha;
    s.historial = [{ fecha, estado: 'puntual', t: Date.now() }];
    s.precios = [{ desde: fecha, importe }];
    delete s.proximoCobro; delete s.ancla; delete s.finPrueba; delete s.finAcceso; delete s.reanuda;
  },
  actualizar(s, hoy) {
    hoy = hoy || F.hoy();
    if (S.esPuntual(s)) return false;
    let cambio = false;
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      if (s.estado === 'prueba' && F.valida(s.finPrueba) && s.finPrueba <= hoy) {
        S.cambiarEstado(s, 'activa', s.finPrueba, { auto: 'Fin de la prueba' });
        s.proximoCobro = s.finPrueba;
        s.ancla = Number(s.finPrueba.slice(8));
        cambio = true;
      } else if (s.estado === 'pausada' && F.valida(s.reanuda) && s.reanuda <= hoy) {
        S.cambiarEstado(s, 'activa', s.reanuda, { auto: 'Fin de la pausa' });
        s.proximoCobro = s.reanuda;
        s.ancla = Number(s.reanuda.slice(8));
        cambio = true;
      } else if (s.estado === 'cancelada' && F.valida(s.finAcceso) && s.finAcceso <= hoy) {
        S.cambiarEstado(s, 'finalizada', s.finAcceso, { auto: 'Fin del acceso' });
        cambio = true;
      } else break;
    }
    if (s.estado === 'activa' && F.valida(s.proximoCobro)) {
      let g = 0;
      while (s.proximoCobro < hoy && g++ < 2000) {
        s.proximoCobro = P.siguiente(s.proximoCobro, s.n, s.unidad, s.ancla);
        cambio = true;
      }
    }
    return cambio;
  },
  /*
   * Cobros estimados entre dos fechas (incluidas). Se toma el próximo cobro como referencia del ciclo
   * y se cuentan las fechas del ciclo en que la suscripción estaba activa.
   * Hacia el futuro, se usan los cambios de estado programados (fin de prueba, fin de pausa, fin de acceso).
   */
  cobros(s, desde, hasta, hoy) {
    hoy = hoy || F.hoy();
    const r = [];
    if (S.esPuntual(s)) {
      if (F.valida(s.alta) && s.alta >= desde && s.alta <= hasta) r.push({ fecha: s.alta, importe: S.importe(s), s, futuro: s.alta > hoy });
      return r;
    }
    const n = s.n, u = s.unidad;
    // Pasado (y hoy): ciclo hacia atrás desde el próximo cobro
    const ref = F.valida(s.proximoCobro) ? s.proximoCobro : s.alta;
    if (desde <= hoy && F.valida(ref)) {
      let g = 0;
      const ancla = s.ancla || Number(ref.slice(8));
      let d = ref;
      while (d > hoy && g++ < 3000) d = P.anterior(d, n, u, ancla);
      // si la referencia está muy atrás (estado no activo), avanzamos el ciclo hasta hoy
      while (P.siguiente(d, n, u, ancla) <= hoy && g++ < 6000) d = P.siguiente(d, n, u, ancla);
      g = 0;
      const tope = s.alta && s.alta > desde ? s.alta : desde;
      while (d >= tope && g++ < 3000) {
        if (d <= hasta && S.estadoEn(s, d) === 'activa') r.push({ fecha: d, importe: S.precioEn(s, d), s });
        d = P.anterior(d, n, u, ancla);
      }
    }
    // Futuro (desde mañana)
    const mañana = F.sumarDias(hoy, 1);
    if (hasta >= mañana) {
      let d = null, fin = null;
      if (s.estado === 'activa') d = s.proximoCobro;
      else if (s.estado === 'prueba' && F.valida(s.finPrueba)) d = s.finPrueba;
      else if (s.estado === 'pausada' && F.valida(s.reanuda)) d = s.reanuda;
      if (F.valida(d)) {
        let g = 0;
        const ancla = s.estado === 'activa' ? s.ancla : Number(d.slice(8));
        while (d <= hasta && g++ < 3000) {
          if (d >= mañana && d >= desde && (!fin || d < fin)) r.push({ fecha: d, importe: S.importe(s), s, futuro: true });
          d = P.siguiente(d, n, u, ancla);
        }
      }
    }
    return r.sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  },
  /* Lo pagado (estimado) desde el alta hasta hoy */
  pagado(s, hoy) {
    hoy = hoy || F.hoy();
    return S.cobros(s, s.alta || '1900-01-01', hoy, hoy).reduce((t, c) => t + c.importe, 0);
  },
  /* Ahorro estimado desde que terminó (finalizada) */
  ahorro(s, hoy) {
    hoy = hoy || F.hoy();
    if (s.estado !== 'finalizada' || !F.valida(s.estadoDesde)) return 0;
    const dias = F.dias(s.estadoDesde, hoy);
    if (dias <= 0) return 0;
    return S.mensual(s) * dias / (365.25 / 12);
  },
  /* Texto corto con lo que pasa ahora */
  situacion(s, hoy) {
    hoy = hoy || F.hoy();
    if (S.esPuntual(s)) return !F.valida(s.alta) ? 'Pago puntual' : s.alta > hoy ? 'Se paga el ' + F.ddmmaaaa(s.alta) + ' (' + F.relativa(s.alta, hoy) + ')' : 'Pagado el ' + F.ddmmaaaa(s.alta);
    switch (s.estado) {
      case 'activa': return F.valida(s.proximoCobro) ? 'Cobro ' + F.relativa(s.proximoCobro, hoy) + ' · ' + F.corta(s.proximoCobro) : 'Sin fecha de cobro';
      case 'prueba': return F.valida(s.finPrueba) ? 'Prueba hasta el ' + F.corta(s.finPrueba) + ' (' + F.relativa(s.finPrueba, hoy) + ')' : 'En prueba';
      case 'pausada': return F.valida(s.reanuda) ? 'Pausada hasta el ' + F.corta(s.reanuda) : 'Pausada';
      case 'cancelada': return F.valida(s.finAcceso) ? 'Acceso hasta el ' + F.corta(s.finAcceso) : 'Cancelada';
      case 'finalizada': return F.valida(s.estadoDesde) ? 'Terminó el ' + F.ddmmaaaa(s.estadoDesde) : 'Finalizada';
    }
    return '';
  },
};

if (typeof module !== 'undefined') module.exports = { F, P, S, ESTADOS, ORDEN_ESTADOS, leerImporte, euros };
