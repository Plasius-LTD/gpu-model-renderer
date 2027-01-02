import { expect, test } from "vitest";
import {
  batchNativeSurfaces as direct,
  prepareNativeGeometry as prepare,
  createNativeBatchCache as cache,
} from "../src/index.js";
const matrix = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function triangle() {
  return {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    indices: new Uint16Array([0, 1, 2]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    tint: [1, 0, 0],
  };
}
test("reuses exact draws while preserving order and private immutable geometry", () => {
  const raw = triangle(),
    geometry = prepare(raw),
    world = matrix(),
    a = { geometry, world, instanceId: 1 },
    b = { geometry, world: matrix(), instanceId: 2 };
  b.world[0] = -1;
  b.world[12] = 2;
  const c = cache(6);
  const ref = direct(
    [
      { ...raw, world: b.world },
      { ...raw, world },
    ],
    6,
  );
  const cold = c.batch([a, b], 6);
  expect(cold.reusedVertices).toBe(0);
  cold.vertices.fill(NaN);
  raw.positions.fill(8);
  raw.indices.fill(0);
  raw.normals.fill(0);
  raw.tint.fill(0);
  const warm = c.batch([b, a], 6);
  expect(warm.reusedVertices).toBe(6);
  expect(warm.vertices).toEqual(ref);
  world[12] = 1;
  const moved = c.batch([a, b], 6);
  expect(moved.reusedVertices).toBe(3);
  expect(moved.vertices[0]).toBe(1);
  const newPose = prepare({
    positions: triangle().positions,
    colors: new Float32Array(9),
  });
  expect(c.batch([{ ...a, geometry: newPose }], 3).reusedVertices).toBe(0);
  c.clear();
  expect(c.batch([b], 3).reusedVertices).toBe(0);
});
test("bounded eviction and atomic output into caller storage", () => {
  const geometry = prepare({ positions: triangle().positions }),
    world = matrix(),
    a = { geometry, world, instanceId: 0 },
    b = { ...a, instanceId: 1 };
  const c = cache(3),
    dst = new Float32Array(80).fill(7);
  expect(() => c.batch([a, b], 5, dst)).toThrow();
  expect(() => c.batch([a, b], 6, dst.subarray(0, 71))).toThrow();
  expect(() =>
    c.batch([a, { ...b, world: world.map(() => 0) }], 6, dst),
  ).toThrow();
  expect(dst.every((v) => v === 7)).toBe(true);
  const result = c.batch([a, b], 6, dst);
  expect(result.vertices.buffer).toBe(dst.buffer);
  expect(result.vertices.length).toBe(72);
  expect(dst[72]).toBe(7);
  expect(c.batch([a], 3).reusedVertices).toBe(0);
  expect(cache(0).batch([a, a], 6).reusedVertices).toBe(0);
  expect(c.batch([], 0).vertices.length).toBe(0);
  expect(() => cache(-1)).toThrow();
  expect(() => c.batch([{ ...a, instanceId: NaN }], 3)).toThrow();
  expect(() => c.batch([{ ...a, geometry: { ...geometry } }], 3)).toThrow();
  expect(() => c.batch([{ ...a, world: [1] }], 3)).toThrow();
  expect(() => prepare({ positions: new Float32Array(1) })).toThrow();
  expect(() =>
    prepare({ ...triangle(), indices: new Uint16Array([0, 1, 3]) }),
  ).toThrow();
});
test("rejects invalid snapshots and invalidates any exact placement change", () => {
  const p = triangle().positions;
  expect(() =>
    prepare({ positions: p, colors: new Float32Array(4) }),
  ).toThrow();
  expect(() =>
    prepare({ positions: p, normals: new Float32Array(2) }),
  ).toThrow();
  expect(() => prepare({ positions: p, tint: [0] })).toThrow();
  const geometry = prepare({
    ...triangle(),
    indices: new Uint32Array([0, 1, 2]),
  });
  const world = matrix(),
    a = { geometry, instanceId: 0, world },
    c = cache(3);
  c.batch([a], 3);
  world[12] = Number.MIN_VALUE;
  expect(c.batch([a], 3).reusedVertices).toBe(0);
  world[12] = Number.MAX_VALUE;
  expect(() => c.batch([a], 3)).toThrow();
});

test("reuses surviving snapshots throughout an oversized frame without changing its bounded LRU", () => {
  const raw = triangle(), geometry = prepare(raw);
  const a = { geometry, world: matrix(), instanceId: 0 },
    b = { ...a, instanceId: 1 },
    c = { ...a, instanceId: 2 };
  const cached = cache(6);
  const expected = direct([a, b, c].map((p) => ({ ...raw, world: p.world })), 9);
  expect(cached.batch([a, b, c], 9).reusedVertices).toBe(0);
  const next = cached.batch([a, b, c], 9);
  expect(next.reusedVertices).toBe(6);
  expect(next.vertices).toEqual(expected);
  // The retained budget still holds only the last two instances.
  expect(cached.batch([a], 3).reusedVertices).toBe(0);
  expect(cached.batch([c], 3).reusedVertices).toBe(3);
});

test("pending reuse cannot resurrect an earlier pose after a duplicate instance is changed", () => {
  const geometry = prepare(triangle()), a = { geometry, world: matrix(), instanceId: 0 };
  const b = { ...a, instanceId: 1 }, changed = { ...a, world: matrix() };
  changed.world[12] = 2;
  const c = cache(3);
  c.batch([a], 3);
  expect(c.batch([b, changed, a], 9).reusedVertices).toBe(0);
  expect(c.batch([a], 3).reusedVertices).toBe(3);
  const destination = new Float32Array(108).fill(7);
  expect(() => c.batch([b, a, { ...a, world: matrix().fill(0) }], 9, destination)).toThrow();
  expect(destination.every((v) => v === 7)).toBe(true);
  c.clear();
  expect(c.batch([a], 3).reusedVertices).toBe(0);
});
