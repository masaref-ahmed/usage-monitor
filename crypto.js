/* Shared crypto for the Firebase signaling path.
 * Everything that goes through the database is encrypted with a key derived from the
 * device pairing code, so a stranger who learns the company code still sees nothing
 * and cannot inject a fake offer/answer.
 */
(function () {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function b64(buf) {
    let s = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function unb64(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function available() {
    return !!(window.crypto && window.crypto.subtle && window.TextEncoder);
  }

  async function deriveKey(code, label) {
    if (!available()) throw new Error('crypto unavailable');
    const norm = String(code || '').replace(/[-\s]/g, '').toUpperCase();
    const base = await crypto.subtle.importKey('raw', enc.encode(norm), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('mutabaa-signal-v1:' + (label || '')), iterations: 60000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = enc.encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, data);
    const out = new Uint8Array(12 + ct.byteLength);
    out.set(iv, 0);
    out.set(new Uint8Array(ct), 12);
    return b64(out);
  }

  async function decrypt(key, blob) {
    const raw = unb64(blob);
    const iv = raw.slice(0, 12);
    const ct = raw.slice(12);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
    return JSON.parse(dec.decode(pt));
  }

  window.MBCrypto = { available: available, deriveKey: deriveKey, encrypt: encrypt, decrypt: decrypt };
})();
