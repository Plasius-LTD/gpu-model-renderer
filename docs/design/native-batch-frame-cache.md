# Native batch cache frame-order reuse

Task #56 follows native PVOX visual LOD work (#50, #53) under site Story
2013. Released renderer 0.9.1 (exact source `1f3d2e4feed3221cc6b5c7801f3d3b5236c5421f`)
uses per-instance LRU retention. When a frame exceeds the retained cache,
processing a miss early can evict a matching entry needed later in that same
frame. Reading all entries in the same draw order then causes another full
transform even when nearly every instance is unchanged. The cache's 400,000
vertex consumer setting is not the problem: it is correctly a retention bound,
not a frame-size limit.

Reserve only exact prior snapshots needed by their first occurrence later in
the submitted frame, before the normal LRU mutation. When that occurrence is
reached, use the ordinary resident entry or its pending snapshot, re-checking
its geometry identity and matrix as usual; remove the reservation immediately.
Do not resurrect a prior entry after a different earlier occurrence of that
instance. No transformed bytes are copied into the reservations. Every reserved
array is part of the existing frame draw memory, so the combined transient
vertex-array ceiling remains bounded by the old retained cache plus frame
vertex budget; the retained vertex count and eviction order remain unchanged.
No public API, capacity, model/detail priority, collision, scene quality,
renderer scheduling, or source asset changes. Invalid final matrices must
still leave caller storage untouched.

With three three-vertex models and a six-vertex LRU, the exact previous source
reuses zero vertices on the second identical oversized frame. The candidate
reuses six with byte-identical output and retains only the same final two
instances. Additional tests preserve duplicate-instance pose invalidation,
cache clear, atomic destination failure, immutable geometry, singular matrices,
strict bounds and exact transform-change behavior. Full package 114 tests / 11
files, 100% line coverage, strict typecheck and lint passed.

## Real native consumer qualification (local candidate, not production)

Actual MacBook Pro M2 Max 32GB, Apple hardware Metal 3, non-fallback adapter.
Same site source `628dcb255c42e365fffe4ccada693553c5466c11` (site #2911
candidate), district and streamed outer ground positions `(0, 2.8)` and
`(116, 0)`. The existing `openDistrictView` submits actual local native PVOX
render frames, 1280×720 DPR1. Compare exact public 0.9.1 module and candidate
bundle via isolated Vite alias; no account, provider, or external requests.
48 changing yaw samples each (`.13 + i * .091` radians, pitch 0); animation
sample time deterministic (`i * 100ms`) and existing detail residency settles
between frames to keep the geometry comparison exact. This is a CPU draw-stage
qualification with real GPU completion after each frame, not an active FPS
benchmark. The fixture deliberately waits for detail and hashes between frames.

| Scene | Official batch median / p95 | Candidate median / p95 | Total draw p95 | Reused vertices (48 frames) |
|---|---:|---:|---:|---:|
| District | 4.8 / 19.9ms | 4.7 / 6.7ms | 23.2 → 9.8ms | 7,755,948 → 9,231,924 |
| Outer | 1.8 / 10.7ms | 1.8 / 3.4ms | 13.5 → 7.1ms | 10,543,992 → 11,791,236 |

All **96** individual model-vertex-byte SHA256 values and complete native
query identity sequences match between official and candidate; total submitted
model vertices remain 13,057,284 and 12,966,330 respectively. Worst baseline
batch frames had 0 or near-zero reuse despite ~430–440k submitted vertices.
No evidence of increased geometry or altered model fidelity. The actual Mac mini
40 FPS acceptance remains independent and has not been re-measured here.

For reproduction, `native-batch-frame-profile.patch` is instrumentation only:
apply it to a disposable site checkout at the exact head above, with existing
locked dependencies and authorized checked-in model fixtures already present.
Build this package normally. From that disposable site checkout, run the
following once for the official registry bundle, once for the candidate bundle
(using installed Chrome and the respective absolute module paths):

```
node profile-model-run.mjs /path/to/chrome /tmp/frame-profile- /path/to/dist/index.js
```

The script uses loopback only and aborts any external requests. It renders 48
frames each at the two actual positions, reporting GPU adapter identity, timing,
per-frame actual submitted model vertices and native query IDs. Compare hashes
and IDs exactly before comparing timings. The checked-in qualification JSON
records both actual module digests, per-frame vertex/hash/reuse/time evidence,
and SHA256 of each matching query identity sequence. It contains no model asset
bytes or screenshots. Candidate-only test proof, not a published package or a
production release receipt.
