# @plasius/gpu-model-renderer

Use `@plasius/gpu-model-core@0.7.2` for both the producer and this bridge.
Load both with ESM `import` or both with CommonJS `require` so they can share
one core instance. Reverify foreign or structured-cloned documents in the
receiving core. Do not force overrides to bypass that boundary.

Named empty takes remain in `animations` with id/duration and empty sampler/channel
arrays. Names, original spans/rates and layer evidence remain on
`prepared.document.animations`. Zero-duration and mixed empty/populated clips
are preserved without synthetic motion/resources. Hosts own evaluation,
deformation and dynamic bounds. Rollback disables remote
`gpu.model.conversion.enabled` and pins a matched producer/core/bridge set.

Prepare verified canonical GPU models as renderer-ready geometry, material slots,
texture resources, joint palettes, skin influences, animation tracks and bounds.
The package follows site ADR 0094. It does not parse file formats, fetch URLs,
decode images, evaluate animation, or upload GPU resources.

## Usage

```ts
import { prepareGpuModelRendererInput } from "@plasius/gpu-model-renderer";

// document is factory output from the same @plasius/gpu-model-core instance.
// The source adapter/runtime owns loading, hashing and resource verification.
const prepared = await prepareGpuModelRendererInput(document, {
  conversionEnabled: remotelyEvaluatedConversionFlag,
  signal: abortController.signal,
  timeoutMs: 30_000,
  maxDecodedBytes: 64 * 1024 * 1024,
});

// Load the renderer only when needed. Image decoding is owned by the host.
const { createCanonicalWavefrontMeshInputs } = await import("@plasius/gpu-renderer");
const meshes = createCanonicalWavefrontMeshInputs({
  document: prepared.document,
  geometry: prepared.geometry,
  textures: decodedTextureSamplesByCanonicalTextureId,
});
```

The renderer is a consumer dependency, not a runtime dependency of this bridge.
The example maps **mesh-local geometry**. Before rendering a scene, the host must
apply `nodes`/`roots` transforms and instancing, and handle skins, morph targets
and animation. `bounds` retains the validated **world-space** canonical bounds.
The current Wavefront canonical adapter supports triangle primitives and a
subset of canonical materials. It rejects unsupported topology/workflows;
callers must preserve that failure or select another renderer. Passing geometry
alone does not bake a scene or implement animation.

`primitives` retains every attribute semantic and a zero-based `materialSlot`
(`null` for the default material). `accessors` contains tightly packed,
little-endian-decoded buffers, including animation and morph accessors.
Non-normalized unsigned integers use `Uint32Array`; other components use
`Float32Array`, including normalized integer attributes. Indices never pass
through floating-point conversion. Missing normals remain absent so the
renderer owns its existing normal fallback.

`skins` contains ordered joint IDs, packed inverse bind matrices, joint indices
and weights. `animations` contains channels, interpolation and decoded sampler
inputs/outputs. The full immutable `document` retains clip names, source
metadata, material extensions, texture binding transforms, colour spaces,
samplers, analytic source references, and diagnostics. Texture entries pair
canonical metadata with verified encoded image resources. Image decoders must
apply their own output limits; the bridge makes no image/network requests.

## Validation and failure handling

Only privately verified `GpuModelDocument` factory output is accepted. Plain
objects and structured clones fail closed; verify clones through
`createAndVerifyGpuModelDocument` in the receiving core instance. Keep core
versions/module instances consistent across adapters and bridge consumers.
The deprecated `packageBootstrap` identity export remains compatible.

This bridge requires the published `@plasius/gpu-model-core` **0.7.2** contract.
Source adapters and the bridge must resolve the same core module instance and
module format. An equal version in a separate install, worker, or ESM/CJS module
instance does not share the private verification brand. Inspect
`npm ls @plasius/gpu-model-core` when integrating; explicitly reverify transferred
clones with the receiving core and its trusted resource-verification port. Do not
cast a plain object to a verified document or disable the brand check.

`nodes` retains optional authored `restLocalTransform` (including quaternion
sign and signed scales) and each node's complete ordered `morphWeights`.
For `node-weights` animation, interpret the output in the target node's binding
order, which can differ between instances of one mesh. For K keys and N bindings,
step/linear outputs contain K*N scalar values; cubic-spline outputs contain
K*3*N scalars, ordered per key as N incoming tangents, N values, N outgoing
tangents. Signed weights and tangents are preserved. The host owns interpolation,
deformation and time-dependent bounds; the bridge retains core's validated base
geometry bounds. Legacy single-shape `weights` channels keep their existing
meaning. New documents must not be handed to an older core instance.

The mesh/material projection tested with `@plasius/gpu-renderer@0.2.69`
does not evaluate node morph animation or check the private document brand.
Its nested core can remain separate. Producers that pass verified documents
directly to this bridge must share its core instance.

Preparation retains the additional `thickness`, `specular`, `specularColor`,
`iridescence`, `iridescenceThickness`, and `anisotropy` bindings, including their
samplers, selected UV sets, transforms, colour spaces, and verified encoded image
resources. Extension factors remain bounded canonical metadata. The bridge
preserves these contracts; the source adapter owns KHR admission, factors,
defaults, channels, and export, while the renderer owns actual texture sampling.
Missing references, mismatched slot usage, image identity, samplers, colour
spaces, or absent UV sets must fail core verification before preparation.

Use published renderer **0.2.53** or a compatible later release for the six
additional channel mappings. Its canonical mapper accepts UV0 and identity
transforms, and explicitly rejects unsupported UV sets or nonidentity transforms.
The generic bridge retains the authored data so the host can choose an appropriate
consumer; it never removes a transform or substitutes UV0 to evade a rejection.
The owning renderer contract is tracked by
[gpu-renderer #252](https://github.com/Plasius-LTD/gpu-renderer/issues/252).
Retaining fields in prepared output does not establish physical rendering fidelity or
[glTF #14](https://github.com/Plasius-LTD/gpu-model-gltf/issues/14) completion.
Keep unsupported assets on the existing consumer path until the released
renderer passes the real source-adapter compatibility fixtures.

Optional `diagnostics` uses the core `GpuModelDiagnosticInput` contract. Core
owns strict/tolerant/forensic evaluation and bounded repair/loss/evidence
ledgers. Strict is the default. Tolerant reports describe repairs already
performed by a source adapter; the bridge performs no repairs. Rejected reports
or canonical error diagnostics prevent preparation in every mode. Forensic raw
evidence is returned only in its explicit report and is never logged here.

`GpuModelRendererError.code` distinguishes `feature-disabled`,
`unverified-document`, `invalid-options`, `budget-exceeded`, `aborted`,
`diagnostics-rejected`, and `resource-read-failed`. Core may also throw its
bounded diagnostics error for malformed reports. Errors contain no payloads,
source URLs or identifiers. No partial output is returned.

The default/fixed ceiling is 64 MiB for encoded buffer copies plus decoded
accessors and skin buffers, preflighted before allocation. The timeout defaults
to 30 seconds and can only be tightened. Resource acquisition is sequential,
with no retries or shared mutable cache. Cancellation/deadline failures discard
partial output. CPU loops check the deadline; run large models in a host worker
so cancellation and main-thread responsiveness remain under host control.
Output containers are frozen; typed arrays are intentionally consumer-owned
and mutable for GPU upload. Accessor views within one result may share a buffer.
Mutations never affect the canonical document or a subsequent preparation.

## Rollout and rollback

- Parent Feature: [site #1153](https://github.com/Plasius-LTD/plasius-ltd-site/issues/1153).
- Feature flag: `gpu.model.conversion.enabled`.
- Source-of-truth evaluator: the host's remote feature-flag service; pass its
  decision as `conversionEnabled` on every preparation. Omission/false rejects.
- Capability: none for this data-only package layer.
- Rollback: disable the remote flag, cancel outstanding preparation via its
  signal, and retain the previous consumer loader and compatible producer/core/
  bridge package pins together. Do not feed new node-weight documents to core0.5.
  No local environment value is used as the normal control plane.

## Development and release

Requires the Node.js 24 version pinned in `.nvmrc` and npm.

```bash
npm ci
npm run typecheck
npm test
npm run test:coverage
npm run lint
npm run build
npm run pack:check
npm pack --dry-run
```

Tests cover canonical geometry/accessor fidelity, scene/rig/animation retention,
rollout and error paths, and the published runtime -> bridge -> published
renderer material-atlas/mesh-acceleration boundary. The runtime test adapter is
a deterministic canonical fixture, **not** a glTF parser. These tests do not
prove the full format conformance matrix in site Story #1160: the current
published GLB canonical importer supports a narrower texture-free static
profile. Actual format-adapter support must be verified separately.

The runtime dependency is `@plasius/gpu-model-core@0.7.2` for canonical
validation and diagnostics. Contract tests use `@plasius/gpu-model-runtime@0.4.1`
and `@plasius/gpu-renderer@0.2.69`. Their nested core versions are not producer
pins for this bridge.

See [ADR 0006](docs/adrs/adr-0006-canonical-renderer-preparation.md) and the
[design and NFR evidence](docs/design/canonical-renderer-preparation.md).
The following decisions record the core versions used at the time of adoption.
Use the current runtime dependency above when integrating the bridge.

- [ADR 0007 — Extended materials and module identity](docs/adrs/adr-0007-extended-material-core-alignment.md)
- [ADR 0008 — Node morph animation](docs/adrs/adr-0008-node-morph-animation-core-alignment.md)
- [ADR 0009 — Empty animation takes](docs/adrs/adr-0009-empty-animation-core-alignment.md)

Apache-2.0. See LICENSE, SECURITY.md, and legal/.

<!-- BEGIN PLASIUS RELEASE INTEGRITY -->
## Release integrity

CI keeps the administrative contributor registry outside Git and npm package
artifacts using exact, case-normalised path checks. CI runs on explicit
GitHub-hosted runners. Publication uses the GitHub-hosted `production` job with
Node 24 and a pinned npm 11.6.2 client. It is token-free and proceeds only while
the prepared SHA is the exact `main` head after successful push-triggered CI.
The completed `0.1.0` bootstrap path has been removed; subsequent releases must
use npm trusted publishing.
<!-- END PLASIUS RELEASE INTEGRITY -->

### Native raster batches

Use `batchNativeSurfaces([{ positions, normals, colors, indices, world }], 600000)` from the package root to create the native renderer's interleaved Float32Array. Supply already admitted triangle data. Positions and optional normals are packed Float32 XYZ. Optional colors are Float32 RGB or RGBA with alpha ignored. Without colors, set a three-component tint or use white. Without normals, vertices default to world up. Optional indices are Uint16 or Uint32. Supply a nonsingular column-major affine 4×4 world matrix. Negative determinant reverses winding. Normals use the normalized inverse transpose.

The caller chooses visible instances and an integer vertex budget up to 1,000,000. The result has 12 floats per vertex (world XYZ, normal XYZ, RGB, 0.9, 0, 0). Empty input returns an empty array. Invalid shapes, out-of-range indices, nonfinite output and budget overflow throw before a batch is returned. Sources stay unchanged. Cache static batches when possible. The function allocates an exact output per call and does not own a GPU device, culling, asset decoding or streaming.

### Reuse unchanged placements

For repeated frames call `prepareNativeGeometry({positions, normals, colors, indices})` **once** per immutable asset or pose. The handle snapshots input arrays and tint. Replace the handle after geometry or material changes. Keep handles local to the package instance. This CPU-only adapter does not read files or choose LODs.

```ts
import { createNativeBatchCache, prepareNativeGeometry } from "@plasius/gpu-model-renderer";

const geometry = prepareNativeGeometry({
  positions: new Float32Array([0,0,0, 1,0,0, 0,1,0]),
});
const cache = createNativeBatchCache(60_000);
const world = [1,0,0,0, 0,1,0,0, 0,0,1,0, 4,0,2,1];
const visible = [{ geometry, instanceId: 7, world }];
const storage = new Float32Array(36);
cache.batch(visible, 3, storage);
const frame = cache.batch(visible, 3, storage);
console.log(frame.reusedVertices); // 3
cache.clear();
```

Use stable nonnegative safe integer IDs per placement. Any different handle or matrix element triggers a complete transform. Each batch follows caller order. The optional destination must hold the whole draw and remains unchanged on validation failure. The returned view aliases that destination, so reuse it only after submission has consumed the data. Without a destination the result owns its storage.

The least-recently-used cache retains up to the requested vertex count (0–1,000,000, at 48 bytes per vertex plus metadata). Draws larger than this cache still render within their separate batch budget. Geometry snapshots cost additional memory while their handles are live. Preparation validates once using a temporary identity draw. Keep the direct API for one-shot batches. Neither path eliminates renderer-side validation or GPU upload.

### CPU camera selection and surface hits

Use the same prepared geometry and column-major affine placement as the raster batch. Supply a projection and camera view matrix to `createNativeFrustum(projection, view)`. The default clip depth is −1 to 1. Pass `"zero-to-one"` for that clip convention. Test `intersectsBox(min, max)`, `intersectsSphere(center, radius)` or `intersectsPlacement(placement)`. Conservative sphere tests admit possible draws and can include invisible geometry.

```ts
const scene = createNativeQueryScene(
  [{ instanceId: 12, geometry, world, side: "both", uvs }],
  50_000,
)
const hit = scene.firstHit({ origin: [0, 1, 3], direction: [0, 0, -1], near: 0, far: 10 })
```

The scene snapshots transforms and optional Float32 UV pairs per position. Rebuild for changed placements. Include blockers alongside interactive surfaces. The nearest hit gives instanceId, zero-based source triangle, world distance and optional UV in the input convention. Convert to display origin once at the consumer. Misses return null. Equal distances favor insertion then triangle order. The default front side follows source winding even for reflections. Back and both are also available. Near and far must be finite, inclusive, nonnegative and ordered.

Caps per scene are 65,536 placements, four million triangles and eight million UV components. An invalid or insufficient budget rejects the scene rather than dropping blockers. Query cost is linear in placements and triangles within ray-intersected bounds. Use for bounded CPU selection, not GPU depth readback, transparent texel testing or authoritative movement.

### Visual model screen footprint

`createNativeFrustum(projection, view, depth).projectBounds(localMin, localMax, world, {widthPx, heightPx})` projects an authoritative local bounding box through the exact native camera/world matrices. Supply the physical drawing buffer dimensions (CSS pixels multiplied by the effective render scale/DPR once). Entirely outside/behind bounds return zero with `visible:false`; near-plane/eye intersections conservatively return the full viewport so detail is never underestimated. Other partial bounds return a clamped rectangle. This is a conservative visual LOD estimate, not occlusion, exact projected silhouette area or a substitute for collision/picking tests. Reuse the same authoritative bounds for all visual tiers.
