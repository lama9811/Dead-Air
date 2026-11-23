// CRC-8 (polynomial 0x07). A CRC of degree 8 catches every burst error up to 8 bits,
// so any single changed character in an ASCII frame is always detected.

const TABLE = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let b = 0; b < 8; b++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
    t[i] = c;
  }
  return t;
})();

/** Two uppercase hex chars. Input must be ASCII (frames always are). */
export function crc8(s: string): string {
  let c = 0;
  for (let i = 0; i < s.length; i++) c = TABLE[(c ^ s.charCodeAt(i)) & 0xff];
  return c.toString(16).toUpperCase().padStart(2, '0');
}
