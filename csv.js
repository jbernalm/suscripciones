'use strict';
/* Importar y exportar CSV con las columnas de Notion:
   Nombre, Cancelación, Cantidad, Date, Días de suscripción, Entidad, Estado, Frecuencia, Tipo */

const CSV = {
  COLUMNAS_EXPORTAR: ['Nombre', 'Cancelación', 'Cantidad', 'Date', 'Días de suscripción', 'Entidad', 'Estado', 'Frecuencia', 'Tipo'],
  /* Nombres de columna que se reconocen (sin tildes y en minúsculas) */
  ALIAS: {
    nombre: ['nombre', 'name', 'suscripcion', 'servicio'],
    cancelacion: ['cancelacion', 'fecha de cancelacion', 'baja', 'fecha de baja', 'fin'],
    cantidad: ['cantidad', 'importe', 'precio', 'coste', 'cost', 'amount'],
    alta: ['date', 'fecha', 'alta', 'fecha de alta', 'inicio', 'fecha de inicio'],
    entidad: ['entidad', 'empresa', 'proveedor', 'compania'],
    estado: ['estado', 'status'],
    frecuencia: ['frecuencia', 'periodicidad', 'periodo', 'pago'],
    tipo: ['tipo', 'categoria', 'category'],
  },

  norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' '); },

  /* Lector de CSV: comillas, saltos de línea dentro de comillas, separador «,» o «;» */
  leer(texto) {
    texto = String(texto || '').replace(/^﻿/, '');
    const primera = texto.split(/\r?\n/)[0] || '';
    const sep = (primera.split(';').length > primera.split(',').length) ? ';' : ',';
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === sep) { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo); campo = '';
        if (fila.some(x => x.trim() !== '')) filas.push(fila);
        fila = [];
      } else campo += c;
    }
    fila.push(campo);
    if (fila.some(x => x.trim() !== '')) filas.push(fila);
    return filas;
  },

  escribir(filas) {
    return '﻿' + filas.map(f => f.map(v => {
      const s = String(v == null ? '' : v);
      return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\r\n') + '\r\n';
  },

  /* Fechas: 21/04/2026, 21-4-2026, 2026-04-21, «April 21, 2026», «21 de abril de 2026» (se ignora la hora) */
  MESES: { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 },
  fecha(txt) {
    const s = CSV.norm(txt);
    if (!s) return '';
    let m, d, mes, a;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { a = +m[1]; mes = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { d = +m[1]; mes = +m[2]; a = +m[3]; }
    else if ((m = s.match(/^([a-z]+)\.? (\d{1,2}),? (\d{4})/))) { mes = CSV.MESES[m[1].slice(0, 3)]; d = +m[2]; a = +m[3]; }
    else if ((m = s.match(/^(\d{1,2}) (?:de )?([a-z]+)\.?,? (?:de )?(\d{4})/))) { d = +m[1]; mes = CSV.MESES[m[2].slice(0, 3)]; a = +m[3]; }
    else return null;
    if (a < 100) a += 2000;
    if (!mes || mes > 12 || !d || d > F.diasMes(a, mes - 1)) return null;
    return a + '-' + String(mes).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  },

  estado(txt) {
    const s = CSV.norm(txt);
    if (!s) return null;
    if (/prueba|trial/.test(s)) return 'prueba';
    if (/paus/.test(s)) return 'pausada';
    if (/cancel|baja|final|termin|inactiv|anulad/.test(s)) return 'cancelada';
    if (/activ|vigente|en curso|si$/.test(s)) return 'activa';
    return undefined;
  },
  ESTADO_EXPORTAR: { activa: 'Activo', prueba: 'En prueba', pausada: 'Pausado', cancelada: 'Cancelado', finalizada: 'Cancelado', puntual: 'Pagado' },

  frecuencia(txt) {
    const s = CSV.norm(txt);
    const fijas = { mensual: [1, 'mes'], anual: [1, 'año'], trimestral: [3, 'mes'], semestral: [6, 'mes'], bimestral: [2, 'mes'], cuatrimestral: [4, 'mes'],
      semanal: [1, 'semana'], quincenal: [2, 'semana'], monthly: [1, 'mes'], yearly: [1, 'año'], annual: [1, 'año'], weekly: [1, 'semana'], bianual: [2, 'año'] };
    if (fijas[s]) return { n: fijas[s][0], unidad: fijas[s][1] };
    if (/^(puntual|unico|pago unico|pago puntual|una vez|unica vez|one[- ]?time|once)$/.test(s)) return { n: 1, unidad: 'unico' };
    let m = s.match(/cada (\d+) (semana|mes|ano|año)/);
    if (m) return { n: Math.max(1, Math.min(60, +m[1])), unidad: m[2].startsWith('sem') ? 'semana' : m[2] === 'mes' || m[2] === 'meses' ? 'mes' : 'año' };
    m = s.match(/cada (\d+) (meses|semanas|anos|años)/);
    if (m) return { n: Math.max(1, Math.min(60, +m[1])), unidad: m[2].startsWith('sem') ? 'semana' : m[2].startsWith('mes') ? 'mes' : 'año' };
    return null;
  },

  ICONOS_TIPO: [[/ong|donac|solidar|benef/, '🤝'], [/informa|prensa|noticia|periodic|revista|lectura|libro/, '📰'], [/music|audio|podcast/, '🎧'],
    [/video|serie|pelicul|stream|tv/, '📺'], [/software|nube|cloud|app/, '☁️'], [/deport|gimnas|salud|fitness/, '🏋️'], [/juego|game/, '🎮'],
    [/telef|movil|internet|fibra/, '📶'], [/hogar|seguro|casa|luz|agua|gas/, '🏠'], [/formac|curso|idioma|educa/, '🎓'], [/transport|coche|moto/, '🚗'], [/comida|aliment/, '🍔']],
  iconoTipo(nombre) { const n = CSV.norm(nombre); for (const [re, i] of CSV.ICONOS_TIPO) if (re.test(n)) return i; return '📦'; },

  colorDe(nombre) { let h = 0; for (const c of String(nombre)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORES[h % COLORES.length]; },

  /* Primer cobro del ciclo (desde el alta) que cae hoy o después */
  cicloDesde(alta, n, u, hoy) {
    let d = alta, g = 0;
    const ancla = Number(alta.slice(8));
    while (d < hoy && g++ < 5000) d = P.siguiente(d, n, u, ancla);
    return d;
  },

  /*
   * Analiza el CSV sin tocar nada. Devuelve las suscripciones nuevas, las que cambian (con la lista de cambios),
   * las que quedan igual y los avisos. ctx = { subs, categorias, hoy }
   */
  analizar(texto, ctx) {
    const hoy = ctx.hoy || F.hoy();
    const filas = CSV.leer(texto);
    if (!filas.length) throw new Error('El archivo está vacío.');
    const cab = filas[0].map(CSV.norm);
    const col = {};
    for (const [clave, alias] of Object.entries(CSV.ALIAS)) {
      const i = cab.findIndex(c => alias.includes(c));
      if (i >= 0) col[clave] = i;
    }
    if (col.nombre === undefined) throw new Error('No encuentro la columna «Nombre». ¿Es el CSV exportado de Notion?');
    if (col.cantidad === undefined) throw new Error('No encuentro la columna «Cantidad».');
    const avisos = [];
    const resultado = { nuevas: [], cambios: [], iguales: [], avisos, tiposNuevos: [], columnas: Object.keys(col) };
    const ignoradas = filas[0].filter((c, i) => !Object.values(col).includes(i) && CSV.norm(c) !== 'dias de suscripcion' && c.trim());
    if (ignoradas.length) avisos.push('Columnas que no se usan: ' + ignoradas.join(', ') + '.');

    // tipos (categorías) conocidos y nuevos
    const tipos = ctx.categorias.map(c => ({ id: c.id, nombre: c.nombre, icono: c.icono }));
    const tipoPorNombre = nombre => {
      const n = CSV.norm(nombre);
      if (!n) return null;
      let t = tipos.find(x => CSV.norm(x.nombre) === n);
      if (!t) {
        t = { id: 'c-' + n.replace(/[^a-z0-9]+/g, '-').slice(0, 24) + '-' + Math.random().toString(36).slice(2, 5), nombre: String(nombre).trim(), icono: CSV.iconoTipo(nombre) };
        tipos.push(t);
        resultado.tiposNuevos.push(t);
      }
      return t;
    };

    const existentes = Object.values(ctx.subs);
    const usadas = new Set();
    const vistos = new Set();
    filas.slice(1).forEach((f, k) => {
      const linea = k + 2;
      const v = clave => col[clave] === undefined ? '' : String(f[col[clave]] || '').trim();
      const nombre = v('nombre');
      if (!nombre) { avisos.push('Fila ' + linea + ': sin nombre, se salta.'); return; }
      const etiqueta = '«' + nombre + '»';
      const clave = CSV.norm(nombre);
      if (vistos.has(clave)) { avisos.push(etiqueta + ' aparece repetida en el CSV: solo se usa la primera.'); return; }
      vistos.add(clave);

      const importe = leerImporte(v('cantidad'));
      if (!(importe >= 0)) { avisos.push(etiqueta + ': la cantidad «' + v('cantidad') + '» no es un número, se salta.'); return; }
      let alta = CSV.fecha(v('alta'));
      if (alta === null) { avisos.push(etiqueta + ': no entiendo la fecha de alta «' + v('alta') + '».'); alta = ''; }
      let cancel = CSV.fecha(v('cancelacion'));
      if (cancel === null) { avisos.push(etiqueta + ': no entiendo la fecha de cancelación «' + v('cancelacion') + '».'); cancel = ''; }
      let fr = CSV.frecuencia(v('frecuencia'));
      if (!fr) {
        if (v('frecuencia')) avisos.push(etiqueta + ': frecuencia «' + v('frecuencia') + '» desconocida, se toma como mensual.');
        fr = { n: 1, unidad: 'mes' };
      }
      const puntual = fr.unidad === 'unico';
      let est = puntual ? null : CSV.estado(v('estado'));
      if (est === undefined) { avisos.push(etiqueta + ': estado «' + v('estado') + '» desconocido, se toma como activo.'); est = null; }

      // Estado final y fecha de fin (un pago puntual no tiene estado)
      let estado, fin = '', finDesconocido = false;
      if (puntual) estado = 'puntual';
      else if (cancel) { estado = cancel > hoy ? 'cancelada' : 'finalizada'; fin = cancel; }
      else if (est === 'cancelada') { estado = 'finalizada'; fin = hoy; finDesconocido = true; }
      else estado = est || 'activa';
      if (alta && fin && fin < alta) { avisos.push(etiqueta + ': la cancelación es anterior al alta; se usa el alta como fin.'); fin = alta; }

      const tipo = tipoPorNombre(v('tipo'));
      const datos = { nombre, entidad: v('entidad'), importe, alta, n: fr.n, unidad: fr.unidad, estado, fin, finDesconocido, categoria: tipo ? tipo.id : null, tipoNombre: tipo ? tipo.nombre : '' };

      // ¿Ya existe? Mismo nombre (sin tildes ni mayúsculas); si hay varias, la de la misma entidad
      const candidatas = existentes.filter(s => !usadas.has(s.id) && CSV.norm(s.nombre) === clave);
      const e = candidatas.find(s => CSV.norm(s.entidad) === CSV.norm(datos.entidad)) || candidatas[0];
      if (e) {
        usadas.add(e.id);
        const lista = CSV.diferencias(e, datos, ctx);
        if (lista.length) resultado.cambios.push({ id: e.id, nombre: e.nombre, datos, lista });
        else resultado.iguales.push({ id: e.id, nombre: e.nombre });
      } else {
        if (finDesconocido) avisos.push(etiqueta + ': cancelada sin fecha de cancelación; se toma la de hoy (puedes cambiarla en la ficha).');
        if (!alta) avisos.push(etiqueta + (puntual ? ': sin fecha de pago; se toma la de hoy.' : ': sin fecha de alta; se toma la de hoy.'));
        resultado.nuevas.push({ datos });
      }
    });
    return resultado;
  },

  /* Lista de cambios legibles entre una suscripción y los datos del CSV */
  diferencias(e, d, ctx) {
    const r = [];
    const nomTipo = id => { const c = ctx.categorias.find(x => x.id === id); return c ? c.nombre : '—'; };
    if (e.nombre !== d.nombre) r.push('Nombre: ' + e.nombre + ' → ' + d.nombre);
    if ((e.entidad || '') !== d.entidad) r.push('Entidad: ' + (e.entidad || '—') + ' → ' + (d.entidad || '—'));
    if (d.categoria && e.categoria !== d.categoria) r.push('Tipo: ' + nomTipo(e.categoria) + ' → ' + d.tipoNombre);
    if (Math.abs(S.importe(e) - d.importe) > 0.004) r.push('Precio: ' + euros(S.importe(e)) + ' → ' + euros(d.importe) + ' (desde hoy)');
    if (e.n !== d.n || e.unidad !== d.unidad) r.push('Frecuencia: ' + P.nombre(e.n, e.unidad) + ' → ' + P.nombre(d.n, d.unidad));
    if (d.alta && e.alta !== d.alta) r.push('Alta: ' + (F.ddmmaaaa(e.alta) || '—') + ' → ' + F.ddmmaaaa(d.alta));
    const cerrada = x => x === 'cancelada' || x === 'finalizada';
    if (d.finDesconocido && cerrada(e.estado)) { /* ya está dada de baja: se conserva su fecha */ }
    else if (e.estado !== d.estado) r.push('Estado: ' + ESTADOS[e.estado].nombre + ' → ' + ESTADOS[d.estado].nombre + (d.fin ? ' (' + F.ddmmaaaa(d.fin) + ')' : ''));
    else if (d.estado === 'cancelada' && e.finAcceso !== d.fin) r.push('Acceso hasta: ' + F.ddmmaaaa(e.finAcceso) + ' → ' + F.ddmmaaaa(d.fin));
    else if (d.estado === 'finalizada' && e.estadoDesde !== d.fin) r.push('Terminó: ' + F.ddmmaaaa(e.estadoDesde) + ' → ' + F.ddmmaaaa(d.fin));
    return r;
  },

  /* Suscripción nueva a partir de una fila */
  crear(d, hoy) {
    const alta = d.alta || hoy;
    const s = {
      id: S.nuevoId(), nombre: d.nombre, entidad: d.entidad, categoria: d.categoria || 'c-otros', icono: '', color: CSV.colorDe(d.nombre),
      n: d.n, unidad: d.unidad, metodo: '', alta, precios: [{ desde: alta, importe: d.importe }], historial: [],
    };
    if (d.unidad === 'unico') { S.hacerPuntual(s, alta, d.importe); s.mod = Date.now(); return s; }
    const ciclo = CSV.cicloDesde(alta, d.n, d.unidad, hoy);
    s.proximoCobro = ciclo; s.ancla = Number(alta.slice(8));
    if (d.estado === 'activa' || d.estado === 'prueba') S.cambiarEstado(s, d.estado, alta);
    else {
      S.cambiarEstado(s, 'activa', alta);
      const cuando = d.estado === 'finalizada' ? d.fin : (hoy > alta ? hoy : alta);
      S.cambiarEstado(s, d.estado, cuando);
    }
    if (d.estado === 'prueba') s.finPrueba = ciclo > hoy ? ciclo : P.siguiente(ciclo, d.n, d.unidad, s.ancla);
    if (d.estado === 'cancelada') s.finAcceso = d.fin;
    S.actualizar(s, hoy);
    s.mod = Date.now();
    return s;
  },

  /* Aplica los cambios de una fila a una suscripción existente */
  actualizar(s, d, hoy) {
    s.nombre = d.nombre;
    s.entidad = d.entidad;
    if (d.categoria) s.categoria = d.categoria;
    if (d.unidad === 'unico') {
      // pago puntual: solo fecha e importe
      const fecha = d.alta || s.alta || hoy;
      if (!S.esPuntual(s) || s.alta !== fecha || Math.abs(S.importe(s) - d.importe) > 0.004) S.hacerPuntual(s, fecha, d.importe);
      return s;
    }
    if (S.esPuntual(s)) {
      // de pago puntual a periódica: se rehace como nueva conservando lo demás
      const nueva = CSV.crear(d, hoy);
      ['n', 'unidad', 'alta', 'precios', 'historial', 'estado', 'estadoDesde', 'proximoCobro', 'ancla', 'finAcceso', 'finPrueba'].forEach(k => {
        if (nueva[k] === undefined) delete s[k]; else s[k] = nueva[k];
      });
      return s;
    }
    let recalcular = false;
    if (d.alta && s.alta !== d.alta) {
      s.alta = d.alta;
      const pr = S.precios(s);
      if (pr.length && (pr.length === 1 || d.alta < pr[1].desde)) { pr[0].desde = d.alta; s.precios = pr; }
      const h = S.historial(s);
      if (h.length && (h.length === 1 || d.alta <= h[1].fecha)) { const o = s.historial.find(x => x.t === h[0].t && x.fecha === h[0].fecha); if (o) o.fecha = d.alta; }
      recalcular = true;
    }
    if (s.n !== d.n || s.unidad !== d.unidad) { s.n = d.n; s.unidad = d.unidad; recalcular = true; }
    if (recalcular && F.valida(s.alta)) { s.proximoCobro = CSV.cicloDesde(s.alta, s.n, s.unidad, hoy); s.ancla = Number(s.alta.slice(8)); }
    if (Math.abs(S.importe(s) - d.importe) > 0.004) {
      s.precios = S.precios(s).filter(p => p.desde !== hoy);
      if (!s.precios.length || s.precios[0].desde > hoy) s.precios = [{ desde: s.alta || hoy, importe: d.importe }];
      else s.precios.push({ desde: hoy, importe: d.importe });
    }
    const cerrada = x => x === 'cancelada' || x === 'finalizada';
    if (!(d.finDesconocido && cerrada(s.estado))) {
      if (s.estado !== d.estado) {
        if (d.estado === 'finalizada') { S.cambiarEstado(s, 'finalizada', d.fin); delete s.reanuda; delete s.finPrueba; }
        else if (d.estado === 'cancelada') { S.cambiarEstado(s, 'cancelada', hoy); s.finAcceso = d.fin; delete s.reanuda; }
        else if (d.estado === 'activa') {
          S.cambiarEstado(s, 'activa', hoy);
          if (F.valida(s.alta)) { s.proximoCobro = CSV.cicloDesde(s.alta, s.n, s.unidad, hoy); s.ancla = Number(s.alta.slice(8)); }
          delete s.finAcceso; delete s.reanuda; delete s.finPrueba;
        } else if (d.estado === 'pausada') { S.cambiarEstado(s, 'pausada', hoy); delete s.reanuda; }
        else if (d.estado === 'prueba') { S.cambiarEstado(s, 'prueba', hoy); s.finPrueba = CSV.cicloDesde(s.alta || hoy, s.n, s.unidad, F.sumarDias(hoy, 1)); }
      } else if (d.estado === 'cancelada' && s.finAcceso !== d.fin) s.finAcceso = d.fin;
      else if (d.estado === 'finalizada' && s.estadoDesde !== d.fin) {
        const ult = S.historial(s).pop();
        if (ult && ult.estado === 'finalizada') { const o = s.historial.find(x => x.t === ult.t && x.fecha === ult.fecha); if (o) o.fecha = d.fin; }
        s.estadoDesde = d.fin;
      }
    }
    S.actualizar(s, hoy);
    return s;
  },

  exportar(subs, categorias, hoy) {
    hoy = hoy || F.hoy();
    const filas = [CSV.COLUMNAS_EXPORTAR];
    const ord = subs.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
    for (const s of ord) {
      const fin = s.estado === 'cancelada' ? s.finAcceso : s.estado === 'finalizada' ? s.estadoDesde : '';
      const hasta = fin && fin < hoy ? fin : hoy;
      const dias = !S.esPuntual(s) && F.valida(s.alta) && s.alta <= hasta ? F.dias(s.alta, hasta) : '';
      const cat = categorias.find(c => c.id === s.categoria);
      const imp = Math.round(S.importe(s) * 100) / 100;
      filas.push([s.nombre, F.ddmmaaaa(fin), String(imp), F.ddmmaaaa(s.alta), dias, s.entidad || '', S.esPuntual(s) && s.alta > hoy ? 'Pendiente' : CSV.ESTADO_EXPORTAR[s.estado], P.nombre(s.n, s.unidad), cat ? cat.nombre : '']);
    }
    return CSV.escribir(filas);
  },
};

if (typeof module !== 'undefined') module.exports = { CSV };
