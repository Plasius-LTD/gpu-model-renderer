# ADR 0011 — Reuse exact native CPU placements

Task #42, Story Plasius-LTD/plasius-ltd-site#2661, Feature Plasius-LTD/plasius-ltd-site#2637.

The released raster interface consumes complete interleaved triangles. Switching it to GPU instancing would require a separate renderer contract. A CPU placement cache can remove repeated preparation without changing device ownership, upload, visibility or material semantics.

Snapshot admitted geometry into private storage. Cache only exact handle and matrix matches per instance. Bound retained draw bytes by vertex count, evict least recently used placements and expose reuse counts. Never hand out cached arrays. Validate the entire draw before copying into caller storage. Use a linear finite-value check on the rounded result for direct and missed draws.

Costs include snapshot memory, temporary validation, copied output and additional cold work. Compare cold and repeated submissions against the previous release with identical ordered triangle bytes. Host controls the disabled hearthward.family-playtest.enabled rollout and existing capabilities. Roll back to direct assembly without changing saved data. Canonical renderer evidence, streaming and LOD selection remain separate.
