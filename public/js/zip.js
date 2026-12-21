/* Fichier ZIP sans compression (les enregistrements sont déjà compressés), préparé dans le navigateur. */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Petits entiers en suite d'octets : [valeur, taille en octets], poids faible d'abord. */
function bytes(...fields) {
  const out = new Uint8Array(fields.reduce((n, [, size]) => n + size, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
    at += size;
  }
  return out;
}

/** files : [{ name, data: Uint8Array }]. Renvoie un Blob. */
export function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], index = [];
  let offset = 0, indexSize = 0;
  for (const { name, data } of files) {
    const label = new TextEncoder().encode(name);
    // Version 2.0, noms en UTF-8 (0x0800), sans compression (0).
    const common = [[20, 2], [0x0800, 2], [0, 2], [time, 2], [date, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [label.length, 2], [0, 2]];
    const local = bytes([0x04034b50, 4], ...common);
    const entry = bytes([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]);
    parts.push(local, label, data);
    index.push(entry, label);
    offset += local.length + label.length + data.length;
    indexSize += entry.length + label.length;
  }
  const end = bytes([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [indexSize, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...index, end], { type: "application/zip" });
}
