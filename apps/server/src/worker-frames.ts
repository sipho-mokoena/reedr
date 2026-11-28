/**
 * The worker's stdio framing (see docs/worker-protocol.md):
 * u32be header length | u32be body length | header JSON | body bytes.
 */

export interface Frame {
  header: Record<string, unknown>;
  body: Uint8Array;
}

export function encodeFrame(
  header: Record<string, unknown>,
  body: Uint8Array = new Uint8Array(),
): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(8 + json.length + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, json.length);
  view.setUint32(4, body.length);
  out.set(json, 8);
  out.set(body, 8 + json.length);
  return out;
}

/** Accumulates stdout chunks and returns every complete frame so far. */
export class FrameDecoder {
  private buffer: Uint8Array = new Uint8Array();

  push(chunk: Uint8Array): Frame[] {
    const merged = new Uint8Array(this.buffer.length + chunk.length);
    merged.set(this.buffer);
    merged.set(chunk, this.buffer.length);
    this.buffer = merged;

    const frames: Frame[] = [];
    for (;;) {
      if (this.buffer.length < 8) break;
      const view = new DataView(this.buffer.buffer, this.buffer.byteOffset, this.buffer.byteLength);
      const headerLength = view.getUint32(0);
      const bodyLength = view.getUint32(4);
      const total = 8 + headerLength + bodyLength;
      if (this.buffer.length < total) break;
      const header = JSON.parse(
        new TextDecoder().decode(this.buffer.subarray(8, 8 + headerLength)),
      );
      frames.push({ header, body: this.buffer.slice(8 + headerLength, total) });
      this.buffer = this.buffer.slice(total);
    }
    return frames;
  }
}
