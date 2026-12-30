import { expect, test } from "vitest";
import { batchNativeSurfaces as batch } from "../src/index.js";

const p = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const world = [0, 2, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1];
const mesh = { positions: p, world };
test("appends indexed and plain triangles with inverse-transpose normals", () => {
  const normals = new Float32Array([1, 1, 0, 1, 1, 0, 1, 1, 0]);
  const colors = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0]);
  const indices = new Uint32Array([2, 0, 1]);
  const a = batch(
    [
      { ...mesh, normals, indices, colors },
      { ...mesh, tint: [1, 0, 1] },
    ],
    6,
  );
  expect(a.length).toBe(72);
  expect([...a.slice(0, 3)]).toEqual([4, 6, 7]);
  expect(a[3]).toBeCloseTo(-2 / Math.sqrt(5));
  expect(a[4]).toBeCloseTo(1 / Math.sqrt(5));
  expect([...a.slice(6, 9)]).toEqual([0, 0, 1]);
  expect([...a.slice(48, 57)]).toEqual([5, 8, 7, 0, 1, 0, 1, 0, 1]);
  expect(a[57]).toBeCloseTo(0.9);
  expect([...indices]).toEqual([2, 0, 1]);
  expect([...p]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
});
test("reflection preserves face orientation and RGB", () => {
  const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const a = batch([{ ...mesh, world: mirror, colors: p }], 3);
  expect([...a.slice(12, 15)]).toEqual([0, 1, 0]);
  expect([...a.slice(18, 21)]).toEqual([0, 1, 0]);
  expect(a[24]).toBe(-1);
  expect(batch([], 0)).toHaveLength(0);
});
test("rejects unsafe or malformed draws", () => {
  for (const n of [-1, 2, 1.5, Infinity, 1e10])
    expect(() => batch([mesh], n)).toThrow();
  for (const bad of [
    { world: [] },
    { world: world.map(() => 0) },
    { world: world.map((n, i) => (i === 1 ? 0 : n)) },
    { world: world.map((n, i) => (i === 12 ? 1e40 : n)) },
    { indices: new Uint16Array([0, 1, 3]) },
    { indices: new Uint16Array([1]) },
    { positions: p.slice(1) },
    { colors: p.slice(1) },
    { normals: new Float32Array(9) },
    { normals: p.slice(1) },
    { tint: [0, 1, NaN] },
    { positions: p.map(() => Infinity) },
  ])
    expect(() => batch([{ ...mesh, ...bad }], 3)).toThrow();
});
test("preserves a tilted normal under reflection and rejects malformed late draws", () => {
  const mirror = [-2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const normals = new Float32Array([1, 1, 0, 1, 1, 0, 1, 1, 0]);
  const draw = {
    ...mesh,
    world: mirror,
    normals,
    indices: new Uint16Array([0, 1, 2]),
  };
  const a = batch([draw], 3);
  expect(a[3]).toBeCloseTo(-1 / Math.sqrt(5));
  expect(a[4]).toBeCloseTo(2 / Math.sqrt(5));
  expect(() => batch([mesh, draw], 5)).toThrow();
  expect(() =>
    batch(
      [
        mesh,
        { ...draw, colors: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, NaN]) },
      ],
      6,
    ),
  ).toThrow();
  expect(() =>
    batch([{ ...draw, indices: [0, 1, 2] as unknown as Uint16Array }], 3),
  ).toThrow();
});
