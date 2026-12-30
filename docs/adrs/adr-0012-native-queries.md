# ADR 0012 — Query prepared surfaces

Task #47 under Plasius-LTD/plasius-ltd-site#2661 and Feature #2637.

Use immutable geometry handles and weakly held local bounds shared with CPU placement preparation. Retain only static placement snapshots, inverse transforms and copied UVs in a caller-owned scene. Local ray direction remains unnormalized after inversion to preserve world distance. Sphere rejection precedes ordered triangle tests. Frustum selection uses the absolute row sum bound on the squared stretch to account for shear.

This avoids a scene graph dependency and per-instance copies of mesh positions. Dense overlapping bounds may still require testing every triangle. A spatial index would add construction and invalidation costs. Measure consumer preparation separately from queue completion. Display selection never changes inventory, saves or physics. Host access and the disabled hearthward.family-playtest.enabled flag remain unchanged. Roll back to 0.7.0 with the previous consumer.
