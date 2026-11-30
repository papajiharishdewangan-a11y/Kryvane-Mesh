const encoder = new TextEncoder();

function subtle() {
  const api = globalThis.crypto && globalThis.crypto.subtle;
  if (!api) {
    throw new Error('Web Crypto is unavailable — open this app over https or localhost.');
  }
  return api;
}

export function toHex(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomHex(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export function b64FromBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function bytesFromB64(b64) {
  const binary = atob(b64 || '');
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function encodeText(text) {
  return encoder.encode(text);
}

export function decodeText(bytes) {
  return new TextDecoder().decode(bytes);
}

export async function sha256Hex(text) {
  const data = typeof text === 'string' ? encoder.encode(text) : text;
  const digest = await subtle().digest('SHA-256', data);
  return toHex(digest);
}

/** Per-origin AES-256-GCM key, exported as base64 (this simulator keeps it in memory). */
export async function generateKey() {
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = await subtle().exportKey('raw', key);
  return b64FromBytes(new Uint8Array(raw));
}

export async function importKeyB64(b64) {
  return subtle().importKey('raw', bytesFromB64(b64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

// AES-256-GCM with a 12-byte IV and the 16-byte GCM auth tag appended, so the
// stored ciphertext is exactly plaintext length + 16 bytes.
export async function encryptBytes(bytes, keyB64) {
  const key = await importKeyB64(keyB64);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const buffer = await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { cipher: new Uint8Array(buffer), iv };
}

export async function decryptBytes(cipher, iv, keyB64) {
  const key = await importKeyB64(keyB64);
  const buffer = await subtle().decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new Uint8Array(buffer);
}
