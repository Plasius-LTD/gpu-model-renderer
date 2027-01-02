import { batchNativeSurfaces, type NativeSurface } from "./batch.js";

type Geometry = Omit<NativeSurface, "world">;
export interface PreparedNativeGeometry {
  readonly vertexCount: number;
}
export interface NativePlacement {
  readonly instanceId: number;
  readonly geometry: PreparedNativeGeometry;
  readonly world: NativeSurface["world"];
}
interface Snapshot {
  key: symbol;
  source: Geometry;
}
const sources = new WeakMap<PreparedNativeGeometry, Snapshot>();
const limit = 1_000_000;
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function check(ok: boolean): asserts ok {
  if (!ok)
    throw new RangeError("Invalid prepared geometry, placement or budget");
}

/** Snapshot immutable CPU inputs once. Reprepare for any geometry or material change. */
export function prepareNativeGeometry(input: Geometry): PreparedNativeGeometry {
  const { positions, normals, indices, colors, tint } = input;
  check(
    positions instanceof Float32Array &&
      positions.length <= 3 * limit &&
      (indices === undefined ||
        ((indices instanceof Uint16Array || indices instanceof Uint32Array) &&
          indices.length <= limit)) &&
      (normals === undefined ||
        (normals instanceof Float32Array &&
          normals.length === positions.length)) &&
      (colors === undefined ||
        (colors instanceof Float32Array && colors.length <= 4 * limit)) &&
      (tint === undefined || (Array.isArray(tint) && tint.length === 3)),
  );
  const source: Geometry = {
    positions: new Float32Array(positions),
    normals: normals && new Float32Array(normals),
    indices:
      indices instanceof Uint16Array
        ? new Uint16Array(indices)
        : indices && new Uint32Array(indices),
    colors: colors && new Float32Array(colors),
    tint: tint && [tint[0]!, tint[1]!, tint[2]!],
  };
  const vertexCount = indices?.length ?? positions.length / 3;
  batchNativeSurfaces([{ ...source, world: identity }], limit);
  const handle = Object.freeze({ vertexCount });
  sources.set(handle, { source, key: Symbol() });
  return handle;
}

interface Entry {
  key: symbol;
  matrix: number[];
  data: Float32Array;
}
export interface NativeBatchCache {
  clear(): void;
  batch(
    placements: readonly NativePlacement[],
    maxVertices: number,
    destination?: Float32Array,
  ): { vertices: Float32Array; reusedVertices: number };
}

/** Per-instance LRU. A cache hit requires the same snapshot and exact matrix elements. */
export function createNativeBatchCache(
  maxCachedVertices: number,
): NativeBatchCache {
  check(
    Number.isInteger(maxCachedVertices) &&
      maxCachedVertices >= 0 &&
      maxCachedVertices <= limit,
  );
  const entries = new Map<number, Entry>();
  let retained = 0;
  return {
    clear() {
      entries.clear();
      retained = 0;
    },
    batch(placements, maxVertices, destination) {
      check(
        Number.isInteger(maxVertices) &&
          maxVertices >= 0 &&
          maxVertices <= limit &&
          Array.isArray(placements) &&
          placements.length <= Math.floor(maxVertices / 3),
      );
      let total = 0;
      for (const { geometry, instanceId, world } of placements) {
        check(
          sources.has(geometry) &&
            Number.isSafeInteger(instanceId) &&
            instanceId >= 0 &&
            world.length === 16,
        );
        total += geometry.vertexCount;
        check(total <= maxVertices);
      }
      check(
        destination === undefined ||
          (destination instanceof Float32Array &&
            destination.length >= total * 12),
      );
      // A large frame can evict its own later hits before they are drawn.
      // Reserve only matching first uses, not the entire previous cache. These
      // arrays will be included in the frame's existing draw memory anyway.
      // The retained cache still applies its original per-instance LRU bound.
      const pending = new Map<number, Entry>();
      const seen = new Set<number>();
      for (const { geometry, instanceId, world } of placements) {
        if (seen.has(instanceId)) continue;
        seen.add(instanceId);
        const entry = entries.get(instanceId);
        if (
          entry &&
          entry.key === sources.get(geometry)!.key &&
          entry.matrix.every((v, i) => Object.is(v, world[i]))
        ) {
          pending.set(instanceId, entry);
        }
      }
      // Resolve every draw before touching caller storage, even if the final matrix is singular.
      let reusedVertices = 0;
      const draws: Float32Array[] = [];
      for (const { geometry, instanceId, world } of placements) {
        const { source, key } = sources.get(geometry)!;
        let entry = entries.get(instanceId);
        if (entry) {
          entries.delete(instanceId);
          retained -= entry.data.length / 12;
        }
        entry ??= pending.get(instanceId);
        pending.delete(instanceId);
        if (
          entry &&
          entry.key === key &&
          entry.matrix.every((v, i) => Object.is(v, world[i]))
        ) {
          reusedVertices += geometry.vertexCount;
        } else {
          const matrix = Array.from({ length: 16 }, (_, i) => world[i]!);
          const data = batchNativeSurfaces(
            [{ ...source, world: matrix }],
            geometry.vertexCount,
          );
          entry = { key, matrix, data };
        }
        draws.push(entry.data);
        if (geometry.vertexCount <= maxCachedVertices) {
          while (retained + geometry.vertexCount > maxCachedVertices) {
            const oldest = entries.keys().next().value!;
            retained -= entries.get(oldest)!.data.length / 12;
            entries.delete(oldest);
          }
          retained += geometry.vertexCount;
          entries.set(instanceId, entry);
        }
      }
      const vertices =
        destination?.subarray(0, total * 12) ?? new Float32Array(total * 12);
      let offset = 0;
      for (const data of draws) {
        vertices.set(data, offset);
        offset += data.length;
      }
      return { vertices, reusedVertices };
    },
  };
}

// Internal read-only access for query preparation. Never expose buffers at the package root.
export function snapshotOf(handle: PreparedNativeGeometry) {
  const snapshot = sources.get(handle);
  if (!snapshot) throw new RangeError("Unknown prepared surface");
  return snapshot.source;
}
