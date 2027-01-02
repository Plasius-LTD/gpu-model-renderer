import {
  snapshotOf,
  type NativePlacement,
  type PreparedNativeGeometry,
} from "./cache.js";
type Matrix = NativePlacement["world"];
type V = [number, number, number];
function check(ok: boolean): asserts ok {
  if (!ok) throw new RangeError("Invalid native query or budget");
}
function validate(a: Matrix, n: number) {
  check(
    (Array.isArray(a) ||
      a instanceof Float32Array ||
      a instanceof Float64Array) &&
      a.length === n,
  );
  for (let i = 0; i < n; i++)
    check(Number.isFinite(a[i]) && Math.abs(a[i]!) <= 3.40282347e38);
}
function vec(a: Matrix, i = 0): V {
  return [a[i]!, a[i + 1]!, a[i + 2]!];
}
function sub(a: V, b: V): V {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot(a: V, b: V) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: V, b: V): V {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function frame(m: Matrix) {
  validate(m, 16);
  check(m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1);
  const a = vec(m),
    b = vec(m, 4),
    c = vec(m, 8),
    offset = vec(m, 12);
  const rows = [cross(b, c), cross(c, a), cross(a, b)];
  const det = dot(a, rows[0]!);
  check(det !== 0);
  const inverse = rows.map((row) => row.map((v) => v / det) as V);
  inverse.forEach((row) => validate(row, 3));
  return {
    offset,
    local: (v: V): V => [
      dot(inverse[0]!, v),
      dot(inverse[1]!, v),
      dot(inverse[2]!, v),
    ],
  };
}
const bounds = new WeakMap<
  PreparedNativeGeometry,
  { center: V; radius: number }
>();
function localBounds(handle: PreparedNativeGeometry) {
  const prior = bounds.get(handle);
  if (prior) return prior;
  const { positions: p } = snapshotOf(handle);
  check(handle.vertexCount > 0);
  const min = vec(p),
    max = vec(p);
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k]!, p[i]!);
    max[k] = Math.max(max[k]!, p[i]!);
  }
  const center = min.map((v, k) => (v + max[k]!) / 2) as V;
  let r2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const d = sub(vec(p, i), center);
    r2 = Math.max(r2, dot(d, d));
  }
  check(Number.isFinite(r2));
  const result = { center, radius: Math.sqrt(r2) };
  bounds.set(handle, result);
  return result;
}

export interface NativeFrustum {
  intersectsSphere(center: Matrix, radius: number): boolean;
  intersectsBox(min: Matrix, max: Matrix): boolean;
  intersectsPlacement(placement: NativePlacement): boolean;
}
/** The physical drawing-buffer viewport, not CSS dimensions. */
export interface NativePixelViewport { readonly widthPx: number; readonly heightPx: number; }
export interface NativeProjectedBounds {
  readonly visible: boolean;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly maxDimensionPx: number;
  readonly nearClipped: boolean;
}
export interface NativeScreenFrustum extends NativeFrustum {
  /** Visual LOD footprint of authoritative local bounds under the world transform. */
  projectBounds(min: Matrix, max: Matrix, world: Matrix, viewport: NativePixelViewport): NativeProjectedBounds;
}
/** Column-major projection × view, with explicit clip depth convention. */
export function createNativeFrustum(
  projection: Matrix,
  view: Matrix,
  depth: "negative-one-to-one" | "zero-to-one" = "negative-one-to-one",
): NativeScreenFrustum {
  validate(projection, 16);
  validate(view, 16);
  check(
    view[3] === 0 &&
      view[7] === 0 &&
      view[11] === 0 &&
      Math.abs(view[15]! - 1) <= 8 * Number.EPSILON,
  );
  check(depth === "negative-one-to-one" || depth === "zero-to-one");
  const rows = [0, 1, 2, 3].map((r) =>
    [0, 4, 8, 12].map(
      (c) =>
        projection[r]! * view[c]! +
        projection[r + 4]! * view[c + 1]! +
        projection[r + 8]! * view[c + 2]! +
        projection[r + 12]! * view[c + 3]!,
    ),
  );
  // Reject numerically rank-deficient clip matrices without using a tiny
  // near-cardinal cosine as a pivot. Normalize each row before choosing the
  // largest remaining pivot; elimination factors stay bounded by one. The
  // original projection × view rows remain untouched for clip geometry.
  const rank = rows.map((row) => {
    const scale = Math.max(...row.map(Math.abs));
    check(Number.isFinite(scale) && scale > 0);
    return row.map((value) => value / scale);
  });
  const rankTolerance = 32 * Number.EPSILON;
  for (let i = 0; i < 4; i++) {
    let j = i;
    for (let k = i + 1; k < 4; k++)
      if (Math.abs(rank[k]![i]!) > Math.abs(rank[j]![i]!)) j = k;
    const pivot = rank[j]!;
    check(Math.abs(pivot[i]!) > rankTolerance);
    rank[j] = rank[i]!;
    rank[i] = pivot;
    for (let k = i + 1; k < 4; k++) {
      const row = rank[k]!, factor = row[i]! / pivot[i]!;
      for (let l = i + 1; l < 4; l++) row[l] = row[l]! - factor * pivot[l]!;
      row[i] = 0;
    }
  }
  const planes = rows.slice(0, 3).flatMap((row, k) =>
    [1, -1].map((sign) => {
      const p = row.map((v, i) =>
        k === 2 && sign === 1 && depth === "zero-to-one"
          ? v
          : rows[3]![i]! + sign * v,
      );
      const length = Math.hypot(...vec(p));
      check(length > 0);
      return p.map((v) => v / length);
    }),
  );
  function intersectsSphere(center: Matrix, radius: number) {
    validate(center, 3);
    check(Number.isFinite(radius) && radius >= 0);
    return planes.every((p) => dot(vec(p), vec(center)) + p[3]! >= -radius);
  }
  return {
    intersectsSphere,
    projectBounds(min, max, world, viewport) {
      validate(min, 3); validate(max, 3); frame(world);
      check(min.every((v,k) => v <= max[k]!));
      const { widthPx, heightPx } = viewport;
      check([widthPx,heightPx].every((v)=>Number.isSafeInteger(v)&&v>0&&v<=32768));
      // Evaluate all eight corners of the transformed authoritative bounds.
      // Linear homogeneous plane tests reject only when every corner is outside.
      const corners: number[][] = [];
      for (const x of [min[0]!,max[0]!]) for (const y of [min[1]!,max[1]!]) for (const z of [min[2]!,max[2]!]) {
        const w = [0,1,2].map(i=>world[i]!*x+world[i+4]!*y+world[i+8]!*z+world[i+12]!);
        const clip = rows.map(row=>row[0]!*w[0]!+row[1]!*w[1]!+row[2]!*w[2]!+row[3]!);
        check(clip.every(Number.isFinite));
        corners.push(clip);
      }
      const near = (c: number[])=>depth==="zero-to-one"?c[2]!:c[3]!+c[2]!;
      const outside = [
        (c:number[])=>c[3]!+c[0]!, (c:number[])=>c[3]!-c[0]!,
        (c:number[])=>c[3]!+c[1]!, (c:number[])=>c[3]!-c[1]!,
        near, (c:number[])=>c[3]!-c[2]!,
      ].some(plane=>corners.every(c=>plane(c)<0));
      if (outside || corners.every(c=>c[3]!<=0)) return {visible:false,widthPx:0,heightPx:0,maxDimensionPx:0,nearClipped:false};
      // Crossing the near plane / eye is intentionally overestimated rather
      // than underestimating the footprint with an unsafe perspective divide.
      if (corners.some(c=>near(c)<0||c[3]!<=0)) return {visible:true,widthPx,heightPx,maxDimensionPx:Math.max(widthPx,heightPx),nearClipped:true};
      const xx=corners.map(c=>c[0]!/c[3]!), yy=corners.map(c=>c[1]!/c[3]!);
      const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
      const w=(clamp(Math.max(...xx))-clamp(Math.min(...xx)))*widthPx/2;
      const h=(clamp(Math.max(...yy))-clamp(Math.min(...yy)))*heightPx/2;
      return {visible:true,widthPx:w,heightPx:h,maxDimensionPx:Math.max(w,h),nearClipped:false};
    },
    intersectsBox(min, max) {
      validate(min, 3);
      validate(max, 3);
      check(min.every((v, k) => v <= max[k]!));
      return planes.every(
        (p) =>
          p[3]! +
            vec(p).reduce((s, v, k) => s + v * (v >= 0 ? max : min)[k]!, 0) >=
          0,
      );
    },
    intersectsPlacement({ world: m, geometry, instanceId }) {
      check(Number.isSafeInteger(instanceId) && instanceId >= 0);
      frame(m);
      const {
        center: [x, y, z],
        radius,
      } = localBounds(geometry);
      const center = [0, 1, 2].map(
        (i) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!,
      );
      // Maximum absolute row sum of MᵀM bounds squared stretch even under shear.
      const columns = [vec(m), vec(m, 4), vec(m, 8)];
      const stretch = Math.sqrt(
        Math.max(
          ...columns.map((a) =>
            columns.reduce((s, b) => s + Math.abs(dot(a, b)), 0),
          ),
        ),
      );
      return intersectsSphere(center, stretch * radius);
    },
  };
}

export interface NativeQueryPlacement extends NativePlacement {
  readonly side?: "front" | "back" | "both";
  readonly uvs?: Float32Array;
}
export interface NativeRay {
  origin: Matrix;
  direction: Matrix;
  near: number;
  far: number;
}
export interface NativeHit {
  instanceId: number;
  triangle: number;
  distance: number;
  uv?: [number, number];
}
export interface NativeQueryScene {
  firstHit(ray: NativeRay): NativeHit | null;
}

/** Static instance snapshot. Distance is measured along a unit world ray. */
export function createNativeQueryScene(
  placements: readonly NativeQueryPlacement[],
  maxTriangles: number,
): NativeQueryScene {
  check(
    Number.isInteger(maxTriangles) &&
      maxTriangles >= 0 &&
      maxTriangles <= 4_000_000 &&
      Array.isArray(placements) &&
      placements.length <= Math.min(65536, maxTriangles),
  );
  const ids = new Set<number>();
  let remaining = maxTriangles,
    uvCount = 0;
  const entries = Array.from(placements, (item: NativeQueryPlacement) => {
    const { instanceId, geometry, world, side = "front", uvs } = item;
    check(
      Number.isSafeInteger(instanceId) &&
        instanceId >= 0 &&
        !ids.has(instanceId) &&
        ["front", "back", "both"].includes(side),
    );
    ids.add(instanceId);
    const { positions, indices } = snapshotOf(geometry);
    remaining -= geometry.vertexCount / 3;
    check(remaining >= 0);
    if (uvs !== undefined) {
      uvCount += uvs.length;
      check(
        uvs instanceof Float32Array &&
          uvs.length === (2 * positions.length) / 3 &&
          uvCount <= 8_000_000 &&
          uvs.every(Number.isFinite),
      );
    }
    return {
      instanceId,
      side,
      positions,
      indices,
      uv: uvs && new Float32Array(uvs),
      count: geometry.vertexCount,
      ...frame(world),
      ...localBounds(geometry),
    };
  });
  return {
    firstHit({ origin, direction, near, far }) {
      validate(origin, 3);
      validate(direction, 3);
      const length = Math.hypot(...direction);
      check(
        length > 0 &&
          Number.isFinite(near) &&
          near >= 0 &&
          Number.isFinite(far) &&
          far >= near,
      );
      const unit = vec(direction).map((x) => x / length) as V;
      let hit: NativeHit | null = null;
      for (const e of entries) {
        // Do not renormalize after inversion. This keeps t in world units even under nonuniform scale.
        const o = e.local(sub(vec(origin), e.offset)),
          d = e.local(unit);
        const delta = sub(e.center, o);
        const closest = Math.max(
          near,
          Math.min(hit?.distance ?? far, dot(delta, d) / dot(d, d)),
        );
        const separation = Math.hypot(
          delta[0] - d[0] * closest,
          delta[1] - d[1] * closest,
          delta[2] - d[2] * closest,
        );
        if (
          separation >
          e.radius + 32 * Number.EPSILON * (Math.hypot(...delta) + e.radius)
        )
          continue;
        for (let i = 0; i < e.count; i += 3) {
          const a = e.indices?.[i] ?? i,
            b = e.indices?.[i + 1] ?? i + 1,
            c = e.indices?.[i + 2] ?? i + 2;
          const p = vec(e.positions, 3 * a),
            u = sub(vec(e.positions, 3 * b), p),
            v = sub(vec(e.positions, 3 * c), p);
          const h = cross(d, v),
            det = dot(u, h);
          if (
            det === 0 ||
            (e.side === "front" && det < 0) ||
            (e.side === "back" && det > 0)
          )
            continue;
          const s = sub(o, p),
            beta = dot(s, h) / det;
          if (beta < 0 || beta > 1) continue;
          const q = cross(s, u),
            gamma = dot(d, q) / det;
          if (gamma < 0 || beta + gamma > 1) continue;
          const t = dot(v, q) / det;
          if (t < near || t > far || (hit && t >= hit.distance)) continue;
          hit = { instanceId: e.instanceId, triangle: i / 3, distance: t };
          if (e.uv) {
            const uv = e.uv;
            const sample = (k: number) =>
              (1 - beta - gamma) * uv[2 * a + k]! +
              beta * uv[2 * b + k]! +
              gamma * uv[2 * c + k]!;
            hit.uv = [sample(0), sample(1)];
          }
        }
      }
      return hit;
    },
  };
}
