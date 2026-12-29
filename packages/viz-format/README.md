# Portable viz archive: schema 2, stored ZIP profile

This is an experimental, unpublished format package. It contains no Studio or
Runtime dependency. A document is a standard single-disk ZIP32 archive with a
root `vizhub-export.json` UTF-8 manifest (no BOM) and inventoried payload files.
It is editable offline, but it is not a promise of offline or successful replay.

## Manifest

All fields below are required except the explicitly optional fields.
Object keys are unique; unknown fields, including extensions, are rejected
rather than silently discarded by a limited reader.

- `format: "viz"`, `schemaVersion: 2`.
- `title` (nonempty string), optional `description`, `license`, `attribution` (strings).
  Missing license means unspecified. Metadata is descriptive, not an ACL or identity.
- `entry`: inventoried path with role source. A minimal consumer can limit this
  to `index.html`; other entry modes must be explicitly accepted by the consumer.
- `runtime`: `package: "@vizhub/runtime"`, exact `version`, nonempty `mode`.
- `files`: array of objects with `path`, `role` (source, data, asset),
  `sizeBytes` (nonnegative integer), `sha256` (64 lowercase hexadecimal digits
  of original uncompressed bytes), optional `mediaType` string.
- `dependencies`: array of objects with `specifier`, exact `version`,
  `locator`, optional `integrity` strings. Exact versions are numeric
  major.minor.patch, optionally with prerelease/build suffix, or immutable
  40/64 lowercase hex revisions. Locators must be pinned references, not
  credential-bearing URLs or embedded library bytes. This profile requires
  canonical HTTPS locators without userinfo, query or fragment, including for
  URL-like specifiers. Producers must establish
  pins truthfully: the codec checks shape and never verifies remote resolution.
- `limitations`: array of objects with nonempty `code`, optional inventoried
  `path`. Producers record unresolved imports, unavailable artifacts or
  other limitations without inventing pins or exposing secrets.

The ZIP contains no extra members. Path order on write is lexical ASCII,
manifest first; readers accept any valid order. Byte identity, not ZIP
container byte identity, is the interchange invariant. Manifest order on
read is preserved. The format has no authorization/provenance assertion.

## Restricted transport profile

ZIP32, store method 0 only (no compression), single disk and no ZIP64,
encryption, data descriptors, extra fields, comments, directories, links,
special entries, nested archives, prefixes, trailers, or hidden/local-only
entries. Central/local headers, stored lengths and CRC32 must agree; every
payload must also match its SHA-256 inventory digest. Digests detect corruption,
not malicious authors. The reader does not extract to a filesystem.

Names are ASCII only in this first profile: each slash-separated nonempty
segment contains letters, digits, underscore, hyphen or dot. No trailing dots,
dot segments, Windows reserved device names, backslash, absolute names, or
case/file-directory aliases, including directory case aliases. Each full path
is at most 240 characters. Unicode and other filenames must be rejected rather
than normalized or renamed silently. Archive-like extensions and ZIP magic in
members are rejected; no recursive unpacking is performed.

Defaults: 26 MiB archive, 25 MiB total member bytes (including manifest),
10 MiB per member, 1 MiB manifest, 512 members (including manifest). Consumers
may lower any bound, never increase it. Storage-only ensures no expansion
beyond the actual input size. No network or runtime execution happens during
read, write or capability inspection.

Payload bytes are opaque. A limited consumer must check its entry, runtime,
roles, file types, and UTF-8 decoding before creating or updating any document.
`inspectCapabilities` reports entry/mode/role mismatches, not runtime
availability or successful rendering. A binary-capable reader preserves
opaque bytes; a text-only consumer rejects such a document atomically.

## API

Modern Node (20+) or secure browser context with TextEncoder, TextDecoder
and Web Crypto. Both use the same byte-only ESM implementation.

```js
import { readViz, writeViz, inspectCapabilities } from "./index.js";
import { fixture } from "./fixture.js";
const encoded = await writeViz(fixture());
const { manifest, files } = await readViz(encoded);
console.log(
  inspectCapabilities(manifest, {
    entries: ["index.html"],
    modes: ["html"],
    roles: ["source", "data"],
  }),
); // unsupported asset role; source inspection still succeeded
// readViz and writeViz both accept a second optional downward-limits object.
```

`readViz` rejects unsupported version/profile, invalid structure, collisions,
CRC/digest disagreement, unlisted/missing members and any bound violation
without returning a partial result. Inspect errors by `VizFormatError.code`
(INVALID, UNSUPPORTED, LIMIT); messages are diagnostic, not stable identifiers.

To save an edited document, pass the manifest metadata, without format or schemaVersion,
and files as `[{path, role, bytes, mediaType?}]` instead of the manifest inventory.
Omit absent optional properties. Pinned dependencies and limitations survive
a save unless the editor intentionally changes them. The writer computes
length and SHA-256 from actual bytes. Do not execute imported code during
inspection or save; preview requires a separate, authorized sandbox process.

## Migration

A legacy v1 manifest or a manifestless ZIP is not schema 2. Route those through
a consciously selected legacy import flow with truthful metadata; never fall
back from corrupt or unknown-version .viz to permissive extraction. Preserve
legacy export behavior separately. Do not claim dependencies are pinned or
replayable because the archive exists. Code can be inspectable even when its
pinned CDN reference no longer exists.

The package is deliberately marked private while the specification and API
are reviewed. A package release requires separate approval, alignment with
released manifest types, compatibility tests, and version selection.
The fixture uses a reserved .invalid domain intentionally; successful validation
does not require that artifact to resolve.
