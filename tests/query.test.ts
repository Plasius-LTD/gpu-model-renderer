import { describe, it, expect } from "vitest";
import {
  createNativeFrustum,
  createNativeQueryScene,
  prepareNativeGeometry,
  type NativeQueryPlacement,
} from "../src/index.js";
const matrix = (z = 0, x = 1) => [
  x,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  z,
  1,
];
const positions = new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]);
function panel(instanceId = 1, z = -4): NativeQueryPlacement {
  return {
    instanceId,
    world: matrix(z),
    geometry: prepareNativeGeometry({
      positions,
      indices: new Uint16Array([0, 1, 2, 2, 1, 3]),
    }),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
  };
}
const wall = {
  instanceId: 2,
  world: matrix(-2),
  geometry: prepareNativeGeometry({ positions: positions.slice(0, 9) }),
};
const ray = { origin: [0, 0, 0], direction: [0, 0, -3], near: 0, far: 5 };
describe("native placement queries", () => {
  it("keeps a frozen UV snapshot, rejects occluded and missed sheet actions", () => {
    const p = panel(),
      s = createNativeQueryScene([p, wall], 3);
    p.uvs!.fill(0);
    (p.world as number[])[14] = 5;
    expect(s.firstHit(ray)).toMatchObject({ instanceId: 2, distance: 2 });
    expect(s.firstHit({ ...ray, origin: [0, 0.75, 0] })).toMatchObject({
      instanceId: 1,
      triangle: 1,
      uv: [0.5, 0.875],
    });
    expect(
      s.firstHit({ ...ray, origin: [0, -0.75, 0], near: 4, far: 4 }),
    ).toMatchObject({ instanceId: 1, uv: [0.5, 0.125] });
    expect(s.firstHit({ ...ray, far: 1 })).toBeNull();
    expect(s.firstHit({ ...ray, origin: [2, 0, 0] })).toBeNull();
    expect(s.firstHit({ ...ray, direction: [1, 0, 0] })).toBeNull();
  });
  it("resolves shared edges and ties in admission order and respects reflected sidedness", () => {
    const p = { ...panel(), world: matrix(-4, -2) };
    expect(
      createNativeQueryScene([p, panel(0)], 4).firstHit(ray),
    ).toMatchObject({ instanceId: 1, triangle: 0 });
    const reverse = { ...ray, origin: [0, 0, -5], direction: [0, 0, 1] };
    expect(createNativeQueryScene([p], 2).firstHit(reverse)).toBeNull();
    for (const side of ["back", "both"] as const)
      expect(
        createNativeQueryScene([{ ...p, side }], 2).firstHit(reverse)?.distance,
      ).toBe(1);
  });
  it("measures world distance on a rotated off-axis triangle", () => {
    const p = {
      ...panel(),
      world: [0, 0, -1, 0, 0, 2, 0, 0, 3, 0, 0, 0, -2, 0, 0, 1],
    };
    expect(
      createNativeQueryScene([p], 2).firstHit({ ...ray, direction: [-2, 1, 0] })
        ?.distance,
    ).toBeCloseTo(Math.sqrt(5));
  });
  it("culls boxes and spheres at inclusive boundaries with both clip conventions", () => {
    const f = createNativeFrustum(matrix(), matrix());
    const rounded = matrix();
    rounded[15] = 1 + Number.EPSILON;
    expect(
      createNativeFrustum(matrix(), rounded).intersectsSphere([0, 0, 0], 0),
    ).toBe(true);
    expect(f.intersectsBox([-1, -2, -3], [1, -1, -1])).toBe(true);
    expect(f.intersectsBox([2, 0, 0], [3, 1, 1])).toBe(false);
    expect(f.intersectsSphere([0, 0, -2], 1)).toBe(true);
    expect(
      createNativeFrustum(matrix(), matrix(), "zero-to-one").intersectsSphere(
        [0, 0, -0.1],
        0,
      ),
    ).toBe(false);
    expect(f.intersectsPlacement(panel())).toBe(false);
    expect(
      createNativeFrustum(matrix(), matrix(4)).intersectsPlacement(panel()),
    ).toBe(true);
    expect(() => f.intersectsBox([2, 0, 0], [1, 0, 0])).toThrow();
    expect(() => f.intersectsSphere([0, 0, 0], -1)).toThrow();
    expect(() => createNativeFrustum(matrix(), matrix(0, 0))).toThrow();
  });
  it("fails closed on invalid inputs or insufficient budgets", () => {
    for (const p of [
      { world: matrix(0, 0) },
      { world: matrix().fill(1) },
      { instanceId: -1 },
      { geometry: { vertexCount: 6 } },
      { uvs: new Float32Array(2) },
      { uvs: new Float32Array(8).fill(NaN) },
    ])
      expect(() => createNativeQueryScene([{ ...panel(), ...p }], 2)).toThrow();
    expect(() => createNativeQueryScene([panel(), wall], 2)).toThrow();
    expect(() => createNativeQueryScene([panel(), panel()], 4)).toThrow();
    expect(() => createNativeQueryScene([], Infinity)).toThrow();
    const s = createNativeQueryScene([wall], 1);
    for (const bad of [
      { direction: [0, 0, 0] },
      { origin: [1] },
      { near: -1 },
      { near: 6 },
      { far: Infinity },
    ])
      expect(() => s.firstHit({ ...ray, ...bad })).toThrow();
  });
});

describe("native projected model footprint", () => {
  const perspective = [1,0,0,0,0,1,0,0,0,0,-11/9,-1,0,0,-20/9,0];
  const min = [-.5,-.5,-.5], max = [.5,.5,.5];
  const view = { widthPx: 800, heightPx: 400 };
  it("uses perspective bounds, actual viewport pixel dimensions, and placement scale rather than distance alone", () => {
    const f = createNativeFrustum(perspective,matrix());
    const near = f.projectBounds(min,max,matrix(-2),view);
    const far = f.projectBounds(min,max,matrix(-5),view);
    const wide = f.projectBounds(min,max,matrix(-5,3),view);
    expect(near.visible).toBe(true);
    expect(near.widthPx).toBeCloseTo(800/3);
    expect(far.widthPx).toBeCloseTo(800/9);
    expect(wide.widthPx).toBeCloseTo(800/3);
    expect(f.projectBounds(min,max,matrix(-5), {widthPx:1600,heightPx:800}).maxDimensionPx).toBeCloseTo(far.maxDimensionPx*2);
    const rotated=[0,1,0,0,-3,0,0,0,0,0,1,0,0,0,-5,1];
    expect(f.projectBounds(min,max,rotated,view).widthPx).toBeCloseTo(wide.widthPx);
    expect(()=>f.projectBounds(min,max,matrix(-5), {widthPx:0,heightPx:400})).toThrow();
  });
  it("retains a real near-cardinal Hearthward rigid camera and rejects degenerate clip matrices", () => {
    // Exact Float32 uniform matrices from the physical renderer at x=-14.375m,
    // yaw=-pi/2. A valid tiny cosine must never be the first elimination pivot.
    const projection = Float32Array.from([
      .8925924897193909,0,0,0,0,1.4281480312347412,0,0,
      0,0,-1.0000200271606445,-1,0,0,-.02000020071864128,0,
    ]);
    const actual = Float32Array.from([
      6.245004513516506e-17,0,-1,0,0,1,0,0,1,0,6.245004513516506e-17,0,
      .02431814931333065,-1.628997564315796,-14.375350952148438,1,
    ]);
    const eye = [-14.375350952148438,1.628997564315796,-.02431814931333065];
    for (const cosine of [actual[0]!,0,-actual[0]!,1e-12,-1e-12]) {
      const rigid = actual.slice(); rigid[0] = cosine; rigid[10] = cosine;
      const frustum = createNativeFrustum(projection,rigid);
      expect(frustum.intersectsSphere([eye[0]!+5,eye[1]!,eye[2]!],.1)).toBe(true);
      expect(frustum.intersectsSphere([eye[0]!-5,eye[1]!,eye[2]!],.1)).toBe(false);
      expect(frustum.intersectsSphere([eye[0]!+5,eye[1]!,eye[2]!+20],.1)).toBe(false);
      const world = matrix();world[12]=eye[0]!+5;world[13]=eye[1]!;world[14]=eye[2]!;
      const footprint=frustum.projectBounds(min,max,world,view);
      expect(footprint.visible).toBe(true);expect(footprint.widthPx).toBeGreaterThan(0);
      expect(footprint.widthPx).toBeLessThan(view.widthPx);
    }
    const duplicate=matrix();duplicate[0]=1;duplicate[1]=1;duplicate[4]=1;duplicate[5]=1;
    expect(()=>createNativeFrustum(duplicate,matrix())).toThrow();
    const illConditioned=duplicate.slice();illConditioned[5]=1+Number.EPSILON;
    expect(()=>createNativeFrustum(illConditioned,matrix())).toThrow();
    // Uniform global projection scaling represents the same clip volume.
    for(const scale of [1e-20,1e20]) {
      const rescaled=Array.from(projection,v=>v*scale);
      expect(createNativeFrustum(rescaled,actual).intersectsSphere([eye[0]!+5,eye[1]!,eye[2]!],.1)).toBe(true);
    }
  });
  it("keeps all cardinal directions stable at actual outer-world travel coordinates", () => {
    const eye = [4996,84.5,-3640];
    const projection = Float32Array.from([.89,0,0,0,0,1.428,0,0,0,0,-1.00002,-1,0,0,-.02,0]);
    for (const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2,Math.PI/2+1e-9,-Math.PI/2-1e-9]) {
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const rigid=Float32Array.from([c,0,s,0,0,1,0,0,-s,0,c,0,-c*eye[0]!+s*eye[2]!,-eye[1]!,-s*eye[0]!-c*eye[2]!,1]);
      const f=createNativeFrustum(projection,rigid);
      expect(f.intersectsSphere([eye[0]!-10*s,eye[1]!,eye[2]!-10*c],.5)).toBe(true);
      expect(f.intersectsSphere([eye[0]!+10*s,eye[1]!,eye[2]!+10*c],.5)).toBe(false);
    }
  });
  it("rejects behind, far and side-frustum bounds, and conservatively retains intersecting near planes", () => {
    const f = createNativeFrustum(perspective,matrix());
    expect(f.projectBounds(min,max,matrix(2),view).visible).toBe(false);
    expect(f.projectBounds(min,max,matrix(-11),view).visible).toBe(false);
    const side=matrix(-5);side[12]=20;
    expect(f.projectBounds(min,max,side,view).visible).toBe(false);
    side[12]=5;
    const clipped=f.projectBounds(min,max,side,view);
    expect(clipped.visible).toBe(true);
    expect(clipped.widthPx).toBeGreaterThan(0);
    expect(clipped.widthPx).toBeLessThan(f.projectBounds(min,max,matrix(-5),view).widthPx);
    expect(f.projectBounds(min,max,matrix(-1),view)).toMatchObject({visible:true,widthPx:800,heightPx:400,nearClipped:true});
    expect(f.projectBounds([-2,-2,-2],[2,2,2],matrix(),view)).toMatchObject({visible:true,nearClipped:true});
    expect(createNativeFrustum(matrix(),matrix(),"zero-to-one").projectBounds([0,0,-.9],[.5,.5,-.2],matrix(),view).visible).toBe(false);
    expect(()=>f.projectBounds(max,min,matrix(),view)).toThrow();
  });
});
