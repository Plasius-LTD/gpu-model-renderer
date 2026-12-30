/** One already admitted surface. World is column-major affine, positions are XYZ. */
export interface NativeSurface {
  positions: Float32Array;
  normals?: Float32Array;
  colors?: Float32Array;
  indices?: Uint16Array | Uint32Array;
  world: readonly number[] | Float32Array | Float64Array;
  tint?: readonly number[];
}

const limit = 1_000_000;
function requireValid(valid: boolean): void {
  if (!valid) throw new RangeError("Invalid native surface or vertex budget");
}

function append(
  out: Float32Array,
  offset: number,
  surface: NativeSurface,
): number {
  const {
    world: m,
    positions: p,
    indices,
    normals,
    colors,
    tint = [1, 1, 1],
  } = surface;
  const size = p.length / 3;
  requireValid(
    m.length === 16 &&
      m.every(Number.isFinite) &&
      m[3] === 0 &&
      m[7] === 0 &&
      m[11] === 0 &&
      m[15] === 1 &&
      tint.length === 3 &&
      tint.every(Number.isFinite) &&
      (!normals ||
        (normals instanceof Float32Array && normals.length === p.length)) &&
      (!colors ||
        (colors instanceof Float32Array &&
          (colors.length === p.length || colors.length === 4 * size))),
  );
  const stride = colors ? colors.length / size : 0;
  const a = m[0]!,
    b = m[4]!,
    c = m[8]!,
    d = m[1]!,
    e = m[5]!,
    f = m[9]!,
    g = m[2]!,
    h = m[6]!,
    i = m[10]!;
  // Cofactors divided by det give the inverse transpose. Normalization removes |det|.
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g;
  const D = c * h - b * i,
    E = a * i - c * g,
    F = b * g - a * h;
  const G = b * f - c * e,
    H = c * d - a * f,
    I = a * e - b * d;
  const det = a * A + b * B + c * C;
  requireValid(Number.isFinite(det) && det !== 0);
  const count = indices?.length ?? size;
  for (let k = 0; k < count; k++) {
    const source = det < 0 && k % 3 !== 0 ? k + (k % 3 === 1 ? 1 : -1) : k;
    const index = indices ? indices[source]! : source;
    requireValid(index < size);
    const j = 3 * index,
      x = p[j]!,
      y = p[j + 1]!,
      z = p[j + 2]!;
    out[offset++] = a * x + b * y + c * z + m[12]!;
    out[offset++] = d * x + e * y + f * z + m[13]!;
    out[offset++] = g * x + h * y + i * z + m[14]!;
    if (normals) {
      const u = normals[j]!,
        v = normals[j + 1]!,
        w = normals[j + 2]!;
      const nx = A * u + B * v + C * w,
        ny = D * u + E * v + F * w,
        nz = G * u + H * v + I * w;
      const length = Math.hypot(nx, ny, nz);
      requireValid(length > 0 && Number.isFinite(length));
      const scale = Math.sign(det) / length;
      out[offset++] = nx * scale;
      out[offset++] = ny * scale;
      out[offset++] = nz * scale;
    } else {
      out[offset++] = 0;
      out[offset++] = 1;
      out[offset++] = 0;
    }
    const rgb = colors ?? tint,
      t = stride * index;
    out[offset++] = rgb[t]!;
    out[offset++] = rgb[t + 1]!;
    out[offset++] = rgb[t + 2]!;
    out[offset++] = 0.9;
    out[offset++] = 0;
    out[offset++] = 0;
  }
  return offset;
}

/** Emit complete native raster triangles or throw. Never writes caller storage. */
export function batchNativeSurfaces(
  surfaces: readonly NativeSurface[],
  maxVertices: number,
): Float32Array {
  requireValid(
    Number.isInteger(maxVertices) &&
      maxVertices >= 0 &&
      maxVertices <= limit &&
      Array.isArray(surfaces) &&
      surfaces.length <= Math.floor(maxVertices / 3),
  );
  let count = 0;
  for (const { positions, indices } of surfaces) {
    requireValid(
      positions instanceof Float32Array &&
        positions.length % 3 === 0 &&
        (indices === undefined ||
          indices instanceof Uint16Array ||
          indices instanceof Uint32Array),
    );
    const length = indices?.length ?? positions.length / 3;
    count += length;
    requireValid(length > 0 && length % 3 === 0 && count <= maxVertices);
  }
  const out = new Float32Array(count * 12);
  let offset = 0;
  for (const surface of surfaces) offset = append(out, offset, surface);
  requireValid(offset === out.length);
  // Validate the rounded Float32 values, including overflow during conversion.
  for (let i = 0; i < offset; i++) {
    requireValid(Number.isFinite(out[i]));
  }
  return out;
}
