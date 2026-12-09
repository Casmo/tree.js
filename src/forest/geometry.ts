// Vertex data of a Forest's Variants: generator buffers as three.js geometry.
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three/webgpu';
import type { GeometryBuffers } from '../generator';

/** Packs generator buffers into one interleaved vertex buffer, so a Variant takes a single vertex buffer slot. */
export function interleavedGeometry(buffers: GeometryBuffers, boundsMargin: number): BufferGeometry {
  const parts: [string, Float32Array, number][] = [
    ['position', buffers.positions, 3],
    ['normal', buffers.normals, 3],
    ['uv', buffers.uvs, 2],
  ];
  if (buffers.colors) parts.push(['color', buffers.colors, 3]);
  for (const [name, { array, itemSize }] of Object.entries(buffers.attributes)) parts.push([name, array, itemSize]);

  const count = buffers.positions.length / 3;
  const stride = parts.reduce((sum, [, , size]) => sum + size, 0);
  const data = new Float32Array(count * stride);
  const interleaved = new InterleavedBuffer(data, stride);
  const geometry = new BufferGeometry();
  let offset = 0;
  for (const [name, array, size] of parts) {
    for (let v = 0; v < count; v++) {
      for (let c = 0; c < size; c++) data[v * stride + offset + c] = array[v * size + c]!;
    }
    geometry.setAttribute(name, new InterleavedBufferAttribute(interleaved, size, offset));
    offset += size;
  }
  geometry.setIndex(new BufferAttribute(buffers.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += boundsMargin;
  geometry.boundingBox!.expandByScalar(boundsMargin);
  return geometry;
}

/** Copies a geometry's attributes into a new geometry (shares the vertex data). */
export function shareGeometry(source: BufferGeometry): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(source.getIndex());
  geometry.boundingBox = source.boundingBox!.clone();
  geometry.boundingSphere = source.boundingSphere!.clone();
  return geometry;
}
