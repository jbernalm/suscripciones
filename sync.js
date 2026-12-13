'use strict';
/* Almacén local (cifrado si hay clave de datos) y copia en la hoja de Google.
   El móvil manda: solo se envía (móvil → hoja). «Restaurar» lee la hoja entera.
   A la hoja solo llegan textos opacos: cifrados (c1:…) si el cifrado está activado. */

const NOMBRE_APP = 'Suscripciones';
const PREFIJO = 'susc-';

const Almacen = {
  dek: null,                 // clave de datos en memoria (no extraíble); null = sin cifrado
  cadena: Promise.resolve(), // las escrituras se hacen en orden
  te: new TextEncoder(),
  async leer(k) {
    const v = localStorage.getItem(k);
    if (v == null) return null;
    if (v.startsWith('c1:')) {
      if (!this.dek) throw new Error('bloqueado');
      return Cripto.descifrar(this.dek, v, k);
    }
    try { return JSON.parse(v); } catch (e) { return null; }
  },
  escribir(k, obj) {
    const json = JSON.stringify(obj); // foto del momento
    this.cadena = this.cadena.then(async () => {
      const val = this.dek ? 'c1:' + Cripto.b64(await Cripto.cifrarBytes(this.dek, this.te.encode(json), k)) : json;
      localStorage.setItem(k, val);
    }).catch(e => console.error('No se pudo guardar', k, e));
    return this.cadena;
  },
  esperar() { return this.cadena; },
  /* Borra solo lo de esta app */
  borrarTodo() {
    Object.keys(localStorage).filter(k => k.startsWith(PREFIJO)).forEach(k => localStorage.removeItem(k));
  },
};

const Sync = {
  c: { ids: [], borrar: [], listas: false },
  cargar(c) { Sync.c = Object.assign({ ids: [], borrar: [], listas: false }, c || {}); },
  guardarCola() { Almacen.escribir(PREFIJO + 'cola', Sync.c); },
  cola() { return Sync.c; },
  pendientes() { return Sync.c.ids.length + Sync.c.borrar.length + (Sync.c.listas ? 1 : 0); },
  marcar(id) { if (!Sync.c.ids.includes(id)) Sync.c.ids.push(id); Sync.c.borrar = Sync.c.borrar.filter(x => x !== id); Sync.guardarCola(); },
  marcarBorrado(id) { Sync.c.ids = Sync.c.ids.filter(x => x !== id); if (!Sync.c.borrar.includes(id)) Sync.c.borrar.push(id); Sync.guardarCola(); },
  marcarListas() { Sync.c.listas = true; Sync.guardarCola(); },
  vaciar() { Sync.c = { ids: [], borrar: [], listas: false }; Sync.guardarCola(); },

  async llamar(url, datos, keepalive) {
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) && !/^http:\/\/localhost[:/]/.test(url)) throw new Error('La URL tiene que ser la del script (https://script.google.com/…/exec)');
    const r = await fetch(url, {
      method: 'POST',
      body: JSON.stringify(datos),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      keepalive: !!keepalive,
      credentials: 'omit',
    });
    if (!r.ok) throw new Error('El script respondió con error ' + r.status);
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('La respuesta no es válida. ¿Es la URL /exec del script?'); }
    if (!j.ok) throw new Error(j.error || 'Error en el script');
    if (!(j.script >= 5)) throw new Error('El script de la hoja es de una versión anterior: pega el Codigo.gs nuevo');
    return j;
  },

  /* Texto que va a la hoja: cifrado con la clave de datos si la hay */
  async empaquetar(obj, aad) { return Almacen.dek ? Cripto.cifrar(Almacen.dek, obj, aad) : JSON.stringify(obj); },
  async desempaquetar(txt, aad, dek) {
    if (typeof txt === 'string' && txt.startsWith('c1:')) {
      if (!dek) throw new Error('La hoja está cifrada: hace falta la frase de cifrado');
      return Cripto.descifrar(dek, txt, aad);
    }
    return JSON.parse(txt);
  },

  enviando: false,
  async enviar(ctx, opciones) {
    opciones = opciones || {};
    if (!ctx.url || Sync.enviando) return { enviados: 0 };
    if (!ctx.clave) throw new Error('Falta la clave del script');
    const c = Sync.c;
    if (!c.ids.length && !c.borrar.length && !c.listas && !opciones.todo) return { enviados: 0 };
    Sync.enviando = true;
    try {
      const ids = (opciones.todo ? Object.keys(ctx.subs) : c.ids.slice()).filter(id => ctx.subs[id]);
      const enviadosMod = {};
      ids.forEach(id => { enviadosMod[id] = ctx.subs[id].mod; });
      const act = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const filas = [];
      for (const id of ids) filas.push({ id, tipo: 'sub', c: await Sync.empaquetar(ctx.subs[id], id), act });
      const conListas = c.listas || opciones.todo;
      if (conListas) filas.push({ id: '_listas', tipo: 'listas', c: await Sync.empaquetar({ categorias: ctx.categorias, metodos: ctx.metodos }, '_listas'), act });
      const borrar = c.borrar.slice();
      await Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'guardar', filas, borrar }, opciones.keepalive);
      // Quitar de la cola solo lo enviado (pudo cambiar algo mientras tanto)
      Sync.c.ids = Sync.c.ids.filter(id => !(id in enviadosMod) || (ctx.subs[id] && ctx.subs[id].mod !== enviadosMod[id]));
      Sync.c.borrar = Sync.c.borrar.filter(id => !borrar.includes(id));
      if (conListas) Sync.c.listas = false;
      Sync.guardarCola();
      return { enviados: ids.length + borrar.length };
    } finally {
      Sync.enviando = false;
    }
  },

  async probar(ctx) { return Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'probar' }); },
  async leerCripto(ctx) { return (await Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'leerCripto' })).sobre; },
  async guardarCripto(ctx, sobre, cambiarFrase) { return Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'guardarCripto', sobre, cambiarFrase: !!cambiarFrase }); },

  /* Lee la hoja y descifra. Devuelve { subs, listas, enClaro } */
  async leer(ctx, dek) {
    const j = await Sync.llamar(ctx.url, { clave: ctx.clave, accion: 'leer' });
    const subs = {};
    let listas = null, enClaro = 0;
    for (const f of j.filas || []) {
      if (!String(f.c).startsWith('c1:')) enClaro++;
      let o;
      try { o = await Sync.desempaquetar(f.c, f.id, dek); }
      catch (e) { if (/frase/.test(e.message)) throw e; throw new Error('No se pueden abrir los datos de la hoja: ¿es la frase correcta?'); }
      if (f.tipo === 'listas') listas = o;
      else if (o && o.id) subs[o.id] = o;
    }
    return { subs, listas, enClaro, antiguas: j.antiguas || 0 };
  },
};
