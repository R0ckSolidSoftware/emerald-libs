# 0004. Draw icons with our own renderer, identified by a revision

- **Status:** Accepted
- **Date:** 2026-11-05

Supersedes [0001](0001-identify-native-renderers-by-image-configuration.md).

## Context

Generated icons were drawn by `block-model-renderer` on headless GL, inside a Docker image built from pinned Debian packages on `snapshot.debian.org`. Each generated icon's id hashed that image's configuration digest, its dependency lock and its Node and `sharp` versions (ADR 0001), so the image was the guarantee that one id always meant the same pixels.

That guarantee depended on the archive. On 2026-11-05, `snapshot.debian.org` failed two of three cold image builds with 503, 504 and "No healthy backends" errors, and the Icons workflow was blocked for hours. A cold build also downloads `gl` and `skia-canvas` binaries from GitHub, and every developer who generates icons needs Docker.

Little of that stack is used. Of 2,149 icon recipes, 1,918 are flat sprites that only need tinting and compositing. The other 231 are vanilla cuboid block models drawn under five fixed GUI poses with `side` lighting. A prototype rasteriser of about 230 lines reproduced 214 of those 231 renders bit-identically at both sizes. The other 17 were all translucent textures, with every pixel within 3 levels.

The alternatives considered:

- **Host the image in a registry and pull it by digest.** This keeps the identity, but the archive is still needed for every rebuild, and routine runs then depend on the registry.
- **Vendor the Debian packages, or pin the toolchain with Nix.** Either changes the image, so it means requalifying the renderer and renaming every icon, and the native stack stays.
- **Name each icon by a hash of its output pixels.** Naming would then require rendering, so the importer, which today is pure data, would need the renderer.
- **Use icons rendered by third parties.** No licence grants their redistribution.

## Decision

We will draw icons with a renderer in this repository, written in TypeScript and run by Node, with only pure-JS dependencies pinned by the lockfile. It replaces `block-model-renderer`, `sharp`, the renderer image and the Docker launcher. PNGs are encoded with a pure-JS deflate, so their bytes don't depend on the CPU. Rotations take their sine and cosine from a polynomial of basic arithmetic, because `Math.sin` and `Math.cos` give different results on Linux arm64. Its lighting is derived from Minecraft's own GUI item lighting, and the code records where each value came from.

Each generated icon's id hashes a renderer revision, an integer, together with the renderer's settings, in place of the image fingerprint. Any change that can alter the pixels of an existing id bumps the revision. Glyphs, which are only cropped and scaled, hash their own glyph revision instead, which covers every glyph, pack glyphs included. A committed golden list holds the SHA-256 of each exported PNG's decoded pixels, icons and glyphs alike. The Icons workflow checks a real export against that list on Linux x64, Linux arm64 and Windows, which catches both a platform that draws differently and a pixel change that ships without a revision bump.

Re-recording the list refuses new pixels under any file name it already holds, whatever the revision. A pixel change can therefore be recorded only after a revision bump has renamed the changed files, so the guarantee doesn't rest on remembering the bump.

The renderer draws only what the corpus needs. The importer treats any recipe outside that set as an unsupported model, records a diagnostic and falls back, so a source refresh never waits on a renderer feature.

## Consequences

- Generating icons needs only Node. No archive, registry or Docker daemon can block it, and the generation tests run in the ordinary checks on any machine.
- Every generated icon is renamed once, because its id no longer contains the image fingerprint. Every glyph is renamed once too, because pack glyphs previously hashed no revision at all, so no bump could rename them if their pixels changed. Nothing consumed the ids when this was decided.
- Sprites and glyphs keep their pixels. Model renders change slightly: of the 231 model recipes, 3 are identical to their last native renders, the other opaque ones are within 1 level, and the translucent ones are within 3. One, `POIGNANT_LUCKY_CLOVER`, is darker, because Minecraft ignores `shade_direction_override` in the GUI. The golden list is recorded from the new renderer, not compared with the old one.
- The renderer is now this repository's code to maintain. A feature it lacks, such as posed sprites or front-lit models, falls back until someone implements it.
- Keeping the same id for the same pixels now rests on the golden list, rather than on an immutable image. Changing pixels without bumping the revision fails the golden check in the Icons workflow, and re-recording the list refuses it. A change that skips both can still merge, because the Icons workflow is not a required check.
- The MPL-2.0 renderer and its notice leave the exported notices.
