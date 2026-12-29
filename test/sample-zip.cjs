'use strict';
const {crc32,deflateRawSync}=require('node:zlib');
// Construct independent, in-memory ZIP32 fixtures using Node's built-in CRC
// and raw DEFLATE. No archive or extracted content is ever written to disk.
function makeZip(entries, comment = '') {
  const local = [], central = [];
  let offset = 0;
  for (const {name, body='text', method=0, flags=0, size, descriptor=false} of entries) {
    const filename = Buffer.from(name);
    const plain = Buffer.from(body);
    const payload = method === 8 ? deflateRawSync(plain) : plain;
    const counts = Buffer.alloc(12);
    counts.writeUInt32LE(crc32(plain), 0);
    counts.writeUInt32LE(payload.length, 4);
    counts.writeUInt32LE(size ?? plain.length, 8);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x800 | flags | (descriptor ? 8 : 0), 6);
    h.writeUInt16LE(method, 8);
    if (!descriptor) counts.copy(h, 14);
    h.writeUInt16LE(filename.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    h.copy(c, 6, 4);
    counts.copy(c, 16);
    c.writeUInt32LE(offset, 42);
    local.push(h, filename, payload);
    central.push(c, filename);
    offset += h.length + filename.length + payload.length;
    if (descriptor) {
      local.push(Buffer.from([0x50, 0x4b, 0x07, 0x08]), counts);
      offset += 16;
    }
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...local, cd, end, Buffer.from(comment)]);
}
module.exports={makeZip};
