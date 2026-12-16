/**
 * URL-safe Patch Serialization & JSON Import/Export helpers.
 */

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const std = b64.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(std);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodePatchToHash(patch) {
  const json = JSON.stringify(patch);
  return `#patch=${toBase64Url(json)}`;
}

export function decodePatchFromHash(hash) {
  if (!hash || !hash.startsWith('#patch=')) return null;
  try {
    const payload = hash.slice('#patch='.length);
    const json = fromBase64Url(payload);
    const obj = JSON.parse(json);
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}
