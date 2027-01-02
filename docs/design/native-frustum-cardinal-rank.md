# Near-cardinal native frustum rank validation

Task #53, follow-up to #50. The released 0.9.0 public package rejects a
normal perspective and near-cardinal finite rigid camera in the actual
Hearthward native renderer. Exact physical camera eye
`[-14.3753510223,1.6289975305,-0.0243181496]`, yaw `-pi/2`; the recorded
Float32 projection and rigid view are in `tests/query.test.ts`. Direct
released-package reproduction does not depend on camera controllers, browser
or feature flags. Source RED occurs at the first-nonzero rank pivot path:
a legitimate rotation cosine ~6.245e-17 becomes the pivot, causing numerical
cancellation and a false rank failure. This is not invalid user movement or
an asset budget overflow.

Validate rank on a copied, individually scaled rank matrix with largest
remaining absolute pivot selection. A relative 32-machine-epsilon tolerance
rejects numerically rank-deficient normalized pivots. Elimination factors are
bounded; the original projection × view rows are unchanged for actual clip
planes, visibility and physical pixel footprint. Uniform global projection
scale remains semantically irrelevant. No API, world, camera, LOD policy,
feature admission or budget change.

RED exact recorded matrix, GREEN same matrix plus exact/near cardinal
variations on either side, all major directions at outer world coordinates
(approximately 5km), genuine duplicate clip rows, ill-conditioned near
linear dependence, global scale extremes and retained near/behind/far/side
visibility. Full package 11 files, 112 tests, 100% line coverage (query and
all files), typecheck/lint/build/public-pack validation passed.

Actual local physical Apple Metal, isolated candidate consumer of the same
Hearthward #2897 source and exact formerly failing cardinal heading, now
renders the real held route and all native frames. Previously failing clear
frame at tick18 and exact recorded camera eye now commits; 50 native model
requests, all actual oak tier requests, no external or microphone requests.
Original authored coals RMS .00603 occupied, .01681 clear; independent loss
still exactly silent, subsequent frame recovers. Candidate archive SHA256
`97964254937bfe1dc872de29a2de2ecc36d4b60372f56b9ccd93c21e93ab2253`,
source 851149e564ff71469ca454a05731e06e5be7493d. Built module SHA256
`30f0e40d40241bba2911703c3352507785fa28dce86005d89dd3efe7b4c440c5`.
Actual public installed module before isolated overlay SHA256
`e37b67db84660400a7d5d7f72b0d54f418b465d431e34b929840dd169fd3e9d9`.
This is candidate-only proof, no site pin, production deployment or claim of
published corrected bytes.
