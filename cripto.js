'use strict';
/* Cifrado de extremo a extremo y PIN. Web Crypto, sin dependencias. */
const Cripto = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  const ITER = 600000;
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

  async function kek(secreto, sal, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode(String(secreto).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter },
      base, { name: 'AES-KW', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  }
  async function sobre(dekExtraible, secreto) {
    const sal = azar(16);
    const k = await kek(secreto, sal, ITER);
    const env = new Uint8Array(await crypto.subtle.wrapKey('raw', dekExtraible, k, 'AES-KW'));
    return { v: 1, iter: ITER, sal: b64(sal), dek: b64(env) };
  }
  // Devuelve la DEK; extraible solo para crear sobres nuevos (cambiar PIN o frase)
  async function abrir(s, secreto, extraible) {
    const k = await kek(secreto, deb64(s.sal), s.iter);
    return crypto.subtle.unwrapKey('raw', deb64(s.dek), k, 'AES-KW', { name: 'AES-GCM' }, !!extraible, ['encrypt', 'decrypt']);
  }
  const nuevaDek = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

  async function cifrarBytes(dek, bytes, aad) {
    const iv = azar(12);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad || '') }, dek, bytes));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return out;
  }
  async function descifrarBytes(dek, u8, aad) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12), additionalData: te.encode(aad || '') }, dek, u8.subarray(12)));
  }
  async function cifrar(dek, obj, aad) { return 'c1:' + b64(await cifrarBytes(dek, te.encode(JSON.stringify(obj)), aad)); }
  async function descifrar(dek, txt, aad) {
    if (typeof txt !== 'string' || !txt.startsWith('c1:')) throw new Error('Dato sin cifrar o dañado');
    return JSON.parse(td.decode(await descifrarBytes(dek, deb64(txt.slice(3)), aad)));
  }
  return { sobre, abrir, nuevaDek, cifrar, descifrar, cifrarBytes, descifrarBytes, b64, deb64 };
})();

/* Desbloqueo con huella: llave de acceso de la plataforma con la extensión WebAuthn PRF. NOMBRE_APP lo define la app. */
const Huella = (() => {
  const te = new TextEncoder();
  const salPrf = () => te.encode(NOMBRE_APP + '-huella-v1'); // fija por app

  async function disponible() {
    if (!window.PublicKeyCredential) return false;
    try {
      if (PublicKeyCredential.getClientCapabilities) {
        const c = await PublicKeyCredential.getClientCapabilities();
        if (c['extension:prf'] === false) return false;
      }
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (e) { return false; }
  }
  async function kekDesde(prf) {
    const base = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: te.encode('envolver-dek') },
      base, { name: 'AES-KW', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  }
  async function evaluar(credId) {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: credId }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salPrf() } } },
    } });
    const r = a.getClientExtensionResults().prf;
    if (!r || !r.results || !r.results.first) throw new Error('sin-prf');
    return r.results.first;
  }
  // dekExtraible: abierta con Cripto.abrir(sobre, pinOFrase, true)
  async function registrar(dekExtraible) {
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: NOMBRE_APP },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: NOMBRE_APP, displayName: NOMBRE_APP },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
      extensions: { prf: { eval: { first: salPrf() } } },
    } });
    const ext = cred.getClientExtensionResults().prf;
    if (!ext || ext.enabled === false) throw new Error('sin-prf');
    const id = new Uint8Array(cred.rawId);
    const prf = (ext.results && ext.results.first) || await evaluar(id); // algunos gestores solo lo dan al autenticar
    const env = new Uint8Array(await crypto.subtle.wrapKey('raw', dekExtraible, await kekDesde(prf), 'AES-KW'));
    return { v: 1, cred: Cripto.b64(id), dek: Cripto.b64(env) };
  }
  async function abrir(s) {
    const prf = await evaluar(Cripto.deb64(s.cred));
    return crypto.subtle.unwrapKey('raw', Cripto.deb64(s.dek), await kekDesde(prf), 'AES-KW',
      { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  return { disponible, registrar, abrir };
})();
