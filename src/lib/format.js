export function formatBytes(n = 0) {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const value = n / Math.pow(1024, i);
  if (i === 0) return `${n} B`;
  return `${value >= 100 ? Math.round(value) : value.toFixed(value >= 10 ? 1 : 2)} ${units[i]}`;
}

export function shortHex(value, size = 8) {
  if (!value) return '—';
  return value.length <= size ? value : `${value.slice(0, size)}…`;
}

export function timeLabel(ts) {
  try {
    return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
  } catch {
    return '--:--:--';
  }
}

export function hexDump(bytes, { limit = 192, perLine = 16 } = {}) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const shown = arr.subarray(0, limit);
  const lines = [];
  for (let i = 0; i < shown.length; i += perLine) {
    const slice = shown.subarray(i, i + perLine);
    const hex = Array.from(slice)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    lines.push({ offset: i.toString(16).padStart(4, '0'), hex });
  }
  return { lines, truncated: bytes.length > limit, total: bytes.length };
}

export function downloadBytes(bytes, name, type) {
  try {
    const blob = new Blob([bytes], { type: type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name || 'download.bin';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
