/** One file to put in a zip archive. */
export interface ZipEntry {
  /** The path inside the archive, with "/" between folders. */
  path: string;
  data: Uint8Array;
}

/** The value for byte n of the CRC-32 checksum that zip uses, built once. */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Writes little-endian numbers one after the other, as [value, byte length] pairs. */
function fields(...values: [value: number, bytes: 2 | 4][]): Uint8Array {
  const result = new Uint8Array(values.reduce((length, [, bytes]) => length + bytes, 0));
  const view = new DataView(result.buffer);
  let offset = 0;
  for (const [value, bytes] of values) {
    if (bytes === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    offset += bytes;
  }
  return result;
}

/** Packs a date as zip stores it: a 16-bit time and a 16-bit date, in local time with 2-second steps. */
function dosDateTime(date: Date): { time: number; date: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * Builds a zip archive that stores the files without compressing them. The app puts JPEG images in it,
 * which do not get smaller, and a little text. The archive can hold up to 65,535 files and 4 GB.
 */
export function createZip(entries: readonly ZipEntry[], modifiedAt: Date): Blob {
  const { time, date } = dosDateTime(modifiedAt);
  const VERSION = 20;
  // Bit 11 says that the paths are UTF-8.
  const FLAGS = 0x0800;
  const STORED = 0;

  const fileParts: Uint8Array[] = [];
  const directoryParts: Uint8Array[] = [];
  let offset = 0;

  for (const { path, data } of entries) {
    const name = new TextEncoder().encode(path);
    // The file header and the directory entry share these fields.
    const shared: [number, 2 | 4][] = [
      [VERSION, 2], [FLAGS, 2], [STORED, 2], [time, 2], [date, 2],
      [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2],
    ];
    const fileHeader = fields([0x04034b50, 4], ...shared);
    directoryParts.push(fields([0x02014b50, 4], [VERSION, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name);
    fileParts.push(fileHeader, name, data);
    offset += fileHeader.length + name.length + data.length;
  }

  const directoryLength = directoryParts.reduce((length, part) => length + part.length, 0);
  const end = fields(
    [0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [directoryLength, 4], [offset, 4], [0, 2],
  );
  // The parts are copied into one buffer, because a Blob takes only buffers that are not shared.
  return new Blob([...fileParts, ...directoryParts, end].map((part) => part.slice()), { type: "application/zip" });
}
