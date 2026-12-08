'use strict';
/* Copia en la hoja de Google. El móvil manda: solo se envía (móvil → hoja). «Restaurar» lee la hoja entera. */

const CABECERA = ['id', 'Nombre', 'Entidad', 'Tipo', 'Estado', 'Importe (€)', 'Periodicidad', 'Al mes (€)', 'Próximo cobro',
  'Fin prueba / acceso / pausa', 'Método de pago', 'Cuenta', 'Alta', 'Cambios de precio', 'Cambios de estado', 'Notas',
  'Enlace', 'Actualizado', 'datos'];

const Sync = {
  CLAVE_COLA: 'susc-cola',
  cola() {
    try { return Object.assign({ ids: [], borrar: [], listas: false }, JSON.parse(localStorage.getItem(Sync.CLAVE_COLA) || '{}')); }
    catch (e) { return { ids: [], borrar: [], listas: false }; }
  },
  guardarCola(c) { localStorage.setItem(Sync.CLAVE_COLA, JSON.stringify(c)); },
  pendientes() { const c = Sync.cola(); return c.ids.length + c.borrar.length + (c.listas ? 1 : 0); },
  marcar(id) { const c = Sync.cola(); if (!c.ids.includes(id)) c.ids.push(id); c.borrar = c.borrar.filter(x => x !== id); Sync.guardarCola(c); },
  marcarBorrado(id) { const c = Sync.cola(); c.ids = c.ids.filter(x => x !== id); if (!c.borrar.includes(id)) c.borrar.push(id); Sync.guardarCola(c); },
  marcarListas() { const c = Sync.cola(); c.listas = true; Sync.guardarCola(c); },
  vaciar() { Sync.guardarCola({ ids: [], borrar: [], listas: false }); },

  async llamar(url, datos, keepalive) {
    const r = await fetch(url, {
      method: 'POST',
      body: JSON.stringify(datos),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      keepalive: !!keepalive,
    });
    if (!r.ok) throw new Error('El script respondió con error ' + r.status);
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('La respuesta no es válida. ¿Es la URL /exec del script?'); }
    if (!j.ok) throw new Error(j.error || 'Error en el script');
    return j;
  },

  /* fila legible para la hoja */
  fila(s, ctx) {
    const cat = ctx.categorias.find(c => c.id === s.categoria);
    const met = ctx.metodos.find(m => m.id === s.metodo);
    const fin = s.estado === 'prueba' ? s.finPrueba : s.estado === 'cancelada' ? s.finAcceso : s.estado === 'pausada' ? s.reanuda : '';
    const precios = S.precios(s).map(p => F.ddmmaaaa(p.desde) + ': ' + importeTexto(p.importe) + ' €').join('\n');
    const estados = S.historial(s).map(h => F.ddmmaaaa(h.fecha) + ': ' + ESTADOS[h.estado].nombre + (h.auto ? ' (automático)' : '')).join('\n');
    return [
      s.id, s.nombre, s.entidad || '', cat ? cat.nombre : '', ESTADOS[s.estado].nombre, S.importe(s), P.nombre(s.n, s.unidad),
      Math.round(S.mensual(s) * 100) / 100,
      s.estado === 'activa' ? F.ddmmaaaa(s.proximoCobro) : '',
      F.ddmmaaaa(fin), met ? met.nombre : '', s.cuenta || '', F.ddmmaaaa(s.alta), precios, estados, s.notas || '', s.url || '',
      new Date(s.mod || Date.now()).toLocaleString('es-ES'), JSON.stringify(s),
    ];
  },

  enviando: false,
  async enviar(ctx, opciones) {
    opciones = opciones || {};
    if (!ctx.url || Sync.enviando) return { enviados: 0 };
    const c = Sync.cola();
    if (!c.ids.length && !c.borrar.length && !c.listas && !opciones.todo) return { enviados: 0 };
    Sync.enviando = true;
    try {
      const ids = opciones.todo ? Object.keys(ctx.subs) : c.ids.slice();
      const filas = ids.filter(id => ctx.subs[id]).map(id => Sync.fila(ctx.subs[id], ctx));
      const listas = (c.listas || opciones.todo) ? { categorias: ctx.categorias, metodos: ctx.metodos } : null;
      const borrar = c.borrar.slice();
      const enviadosMod = {};
      ids.forEach(id => { enviadosMod[id] = ctx.subs[id] ? ctx.subs[id].mod : 0; });
      await Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'guardar', cabecera: CABECERA, filas, borrar, listas }, opciones.keepalive);
      // Quitar de la cola solo lo enviado (pudo cambiar algo mientras tanto)
      const c2 = Sync.cola();
      c2.ids = c2.ids.filter(id => !(id in enviadosMod) || (ctx.subs[id] && ctx.subs[id].mod !== enviadosMod[id]));
      c2.borrar = c2.borrar.filter(id => !borrar.includes(id));
      if (listas) c2.listas = false;
      Sync.guardarCola(c2);
      localStorage.setItem('susc-ultimo-envio', String(Date.now()));
      return { enviados: filas.length + borrar.length };
    } finally {
      Sync.enviando = false;
    }
  },

  async probar(ctx) { return Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'probar' }); },

  async leer(ctx) {
    const j = await Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'leer' });
    const subs = {};
    for (const txt of j.filas || []) {
      try { const s = JSON.parse(txt); if (s && s.id) subs[s.id] = s; } catch (e) { /* fila sin datos válidos */ }
    }
    return { subs, listas: j.listas || null };
  },
};
