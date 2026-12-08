export class ByteWriter {
  buf: Uint8Array<ArrayBuffer>;
  view: DataView;
  pos: number;

  constructor(capacity = 1024) {
    this.buf = new Uint8Array(capacity);
    this.view = new DataView(this.buf.buffer);
    this.pos = 0;
  }

  ensure(extra: number) {
    const need = this.pos + extra;
    if (need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < need) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }

  u8(v: number)  {
    this.ensure(1);
    this.buf[this.pos++] = v;
    return 1;
  }
  f64(v: number) {
    this.ensure(8);
    this.view.setFloat64(this.pos, v);
    this.pos += 8;
    return 8;
  }

  varint(n: number) { // unsigned LEB128, for n < 2^53
    this.ensure(10);
    const before = this.pos;
    while (n >= 0x80) {
      this.buf[this.pos++] = (n % 128) | 0x80;
      n = Math.floor(n / 128);
    }
    this.buf[this.pos++] = n;
    return this.pos - before; // number of bytes written
  }

  bytes(arr: ArrayLike<number>) {
    this.ensure(arr.length);
    this.buf.set(arr, this.pos);
    this.pos += arr.length;
    return arr.length;
  }

  finish() { return this.buf.slice(0, this.pos); } // copy, trimmed to size

  popLastBytes(n: number) {
    const result = this.buf.slice(this.pos-n, this.pos);
    this.pos -= n;
    return result;
  }
}

export class ByteReader {
  buf: Uint8Array;
  view: DataView;
  pos: number;

  constructor(buf: Uint8Array, pos = 0) {
    this.buf = buf;
    // respect byteOffset so views over a larger buffer work correctly
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.pos = pos;
  }

  get remaining() { return this.buf.length - this.pos; }
  get done() { return this.pos >= this.buf.length; }

  private need(n: number) {
    if (this.pos + n > this.buf.length) {
      throw new RangeError(`ByteReader: need ${n} bytes at ${this.pos}, only ${this.remaining} left`);
    }
  }

  u8(): number {
    this.need(1);
    return this.buf[this.pos++];
  }

  f64(): number {
    this.need(8);
    const v = this.view.getFloat64(this.pos); // big-endian, matching the writer's default
    this.pos += 8;
    return v;
  }

  varint(): number { // unsigned LEB128, for values < 2^53
    let result = 0;
    let mul = 1;
    for (let i = 0; i < 8; i++) { // 8 bytes * 7 bits = 56 bits, enough for 2^53
      const b = this.u8();
      result += (b & 0x7f) * mul; // multiply instead of shift: bit ops are 32-bit in JS
      if (b < 0x80) return result;
      mul *= 128;
    }
    throw new RangeError("ByteReader: varint too long");
  }

  // returns a copy, safe to store (e.g. in IndexedDB) without dragging the whole buffer along
  bytes(n: number): Uint8Array<ArrayBuffer> {
    this.need(n);
    const out = this.buf.slice(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  bytesNonCopy(n: number): Uint8Array<ArrayBufferLike> {
    this.need(n);
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  // returns a view without copying; valid only as long as the underlying buffer is unchanged
  peekBytes(n: number): Uint8Array {
    this.need(n);
    return this.buf.subarray(this.pos, this.pos + n);
  }

  skip(n: number) {
    this.need(n);
    this.pos += n;
  }
}
