/** iOS 18.4 以前的 Safari 能解 Opus，但只认苹果的 CAF 外壳，而且要固定码率。这里只换外壳，声音数据不动。 */
let ogg: boolean | undefined;
export function playsOggOpus() {
  return ogg ??= !!document.createElement("audio").canPlayType('audio/ogg; codecs="opus"');
}

const text = (data: Uint8Array, at: number, size: number) => String.fromCharCode(...data.subarray(at, at + size));

export function opusCaf(data: Uint8Array<ArrayBuffer>) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), packets: Uint8Array<ArrayBuffer>[] = [];
  let at = 0, frames = 0, open: Uint8Array<ArrayBuffer>[] = [];
  while (at < data.length) {
    if (text(data, at, 4) !== "OggS") throw Error("录音格式无效");
    const count = data[at + 26], table = at + 27;
    frames = Number(view.getBigInt64(at + 6, true));
    let body = table + count, start = body;
    for (let i = 0; i < count; i++) {
      const size = data[table + i];
      body += size;
      if (size === 255 && i < count - 1) continue;
      open.push(data.subarray(start, body));
      start = body;
      if (size === 255) break; // 这一包在下一页接着
      const whole = new Uint8Array(open.reduce((sum, part) => sum + part.length, 0));
      open.reduce((offset, part) => (whole.set(part, offset), offset + part.length), 0);
      packets.push(whole);
      open = [];
    }
    at = body;
  }
  const [head, , ...sound] = packets;
  if (!head || text(head, 0, 8) !== "OpusHead" || !sound.length) throw Error("录音格式无效");
  const size = sound[0].length, channels = head[9], skip = head[10] | head[11] << 8, valid = frames - skip;
  if (sound.some(packet => packet.length !== size)) throw Error("录音不是固定码率");

  // 每包大小写进 pakt 表、desc 里留 0，是已知旧 iPhone 能放的写法。数字都是大端。
  const table = size < 128 ? [size] : [size >> 7 | 128, size & 127];
  const pakt = 24 + table.length * sound.length, out = new Uint8Array(8 + 44 + 24 + 12 + pakt + 16 + size * sound.length);
  const to = new DataView(out.buffer);
  let end = 8;
  const chunk = (name: string, length: number) => {
    for (let i = 0; i < 4; i++) out[end + i] = name.charCodeAt(i);
    to.setBigInt64(end + 4, BigInt(length));
    const start = end + 12;
    end = start + length;
    return start;
  };
  out.set([0x63, 0x61, 0x66, 0x66, 0, 1]); // caff，第 1 版
  const desc = chunk("desc", 32);
  to.setFloat64(desc, 48000);
  out.set([0x6f, 0x70, 0x75, 0x73], desc + 8); // opus
  to.setUint32(desc + 20, 960); to.setUint32(desc + 24, channels);
  to.setUint32(chunk("chan", 12), (channels === 1 ? 100 : 101) << 16 | channels);
  const list = chunk("pakt", pakt);
  to.setBigInt64(list, BigInt(sound.length)); to.setBigInt64(list + 8, BigInt(valid));
  to.setInt32(list + 16, skip); to.setInt32(list + 20, Math.max(0, sound.length * 960 - frames));
  sound.forEach((_, i) => out.set(table, list + 24 + i * table.length));
  const audio = chunk("data", 4 + size * sound.length) + 4;
  sound.forEach((packet, i) => out.set(packet, audio + i * size));
  return new Blob([out], { type: "audio/x-caf" });
}
