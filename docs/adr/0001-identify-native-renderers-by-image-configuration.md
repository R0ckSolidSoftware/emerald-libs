# 0001. Identify native renderers by image configuration

- **Status:** Superseded by [0004](0004-draw-icons-with-our-own-renderer.md)
- **Date:** 2026-10-02

Carried over from Emerald's ADR 0003, where this decision was first made for the same texture pipeline.

## Context

Generated icon identities include the qualified native rendering environment. Two clean builds of the frozen native recipe reproduce the same image manifest and configuration. Loading that artifact into Docker Desktop's containerd store returns its manifest digest as the local image ID; loading it into a classic Linux Docker store returns its configuration digest. Using the local ID directly would give identical rendering environments different fingerprints or restrict the supported build hosts to one storage backend.

## Decision

Use the SHA-256 image configuration digest as the renderer fingerprint's `imageSha256`. The configuration includes the uncompressed filesystem layer identities and runtime settings. Verify the actual loaded image before asset generation: accept the pinned configuration ID in classic Docker or the explicitly qualified single-platform manifest ID referencing that configuration in containerd. Record and qualify both digests together.

Freeze native acquisition inputs and build timestamps, then prove two fresh artifacts reproduce before updating the pins. Preserve the exact native dependency lock bytes across Windows and Linux. Run pixel tests and compare the pinned corpus by normalized recipe before regenerating manifest asset identities. Application source changes remain outside the native base and cannot alter its fingerprint.

## Consequences

One renderer identity works across the two Docker image stores. Moving from a local image ID to the configuration fingerprint invalidates generated asset filenames and caches, even when qualified pixels remain identical. A changed native environment or qualified manifest requires renewed qualification; supplying a digest through an environment variable is not verification. The verified launcher uses the current Docker context's daemon builder so the loaded native base is available without publishing a builder image.
