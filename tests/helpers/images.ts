// Small images made for tests, and the pixels of a PNG.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** A colour that differs from pixel to pixel. */
export const testPixel = (x: number, y: number) => [(x * 7) % 256, (y * 13) % 256, (x * y) % 256];

/** pixel gives red, green, blue and, for a see-through image, alpha. */
export function png(width: number, height: number, pixel: (x: number, y: number) => number[]): Blob {
  const channels = pixel(0, 0).length, header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, channels === 4 ? 6 : 2], 8);
  const rows = Array.from({ length: height }, (_, y) => [0, ...Array.from({ length: width }, (_, x) => pixel(x, y)).flat()]).flat();
  const chunk = (type: string, data: Buffer) => {
    const named = Buffer.concat([Buffer.from(type), data]), ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(named), 4);
    return [ends.subarray(0, 4), named, ends.subarray(4)];
  };
  return new Blob([Buffer.concat([signature, ...chunk('IHDR', header), ...chunk('IDAT', deflateSync(Buffer.from(rows))), ...chunk('IEND', Buffer.alloc(0))])], { type: 'image/png' });
}

export async function pixelsOf(image: Blob): Promise<{ width: number; height: number; at(x: number, y: number): number[] }> {
  const file = Buffer.from(await image.arrayBuffer()), parts: Buffer[] = [];
  let width = 0, height = 0, channels = 0;
  for (let at = signature.length; at < file.length; at += 12 + file.readUInt32BE(at)) {
    const type = file.toString('latin1', at + 4, at + 8), data = file.subarray(at + 8, at + 8 + file.readUInt32BE(at));
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); channels = data[9] === 6 ? 4 : 3; }
    if (type === 'IDAT') parts.push(data);
  }
  const raw = inflateSync(Buffer.concat(parts)), row = width * channels, pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let i = 0; i < row; i++) {
    const left = i < channels ? 0 : pixels[y * row + i - channels], up = y === 0 ? 0 : pixels[(y - 1) * row + i], corner = i < channels || y === 0 ? 0 : pixels[(y - 1) * row + i - channels];
    const [a, b, c] = [up - corner, left - corner, left + up - 2 * corner].map(Math.abs);
    const guess = [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][raw[y * (row + 1)]];
    pixels[y * row + i] = raw[y * (row + 1) + 1 + i] + guess;
  }
  return { width, height, at: (x, y) => [...pixels.subarray(y * row + x * channels, y * row + (x + 1) * channels), ...channels === 3 ? [255] : []] };
}

/** 8 × 8 pixels. */
export const smallJpeg = new Blob([Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDhvhb+y9/qf9E9P4aKKK+UzTiXMvrL/eHocA8XZv8A2JT/AHn9fef/2Q==', 'base64')], { type: 'image/jpeg' });
