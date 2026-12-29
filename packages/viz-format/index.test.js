/* global TextEncoder, TextDecoder */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readViz, writeViz, inspectCapabilities } from "./index.js";
import { fixture } from "./fixture.js";

const text = (x) => new TextEncoder().encode(x);
const digest = (x) => createHash("sha256").update(x).digest("hex");
const readText = (x) => new TextDecoder().decode(x);
const fails = (code) => (e) => e.name === "VizFormatError" && e.code === code;
// A small independent checksum implementation for intentionally tampered ZIPs.
function crc(bytes) {
  let c = -1;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
// Locate fixture members, permitting CRC-valid attacks against the inner manifest.
function locate(archive, name) {
  const view = new DataView(
    archive.buffer,
    archive.byteOffset,
    archive.byteLength,
  );
  let p = view.getUint32(archive.length - 6, true);
  while (p < archive.length - 22) {
    const n = view.getUint16(p + 28, true);
    if (readText(archive.subarray(p + 46, p + 46 + n)) === name) {
      const local = view.getUint32(p + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true);
      return { p, local, start, size: view.getUint32(p + 24, true), view };
    }
    p += 46 + n;
  }
  throw Error("fixture missing member");
}
function replaceManifest(archive, transform) {
  const { p, local, start, size, view } = locate(archive, "vizhub-export.json");
  const bytes = text(
    transform(readText(archive.subarray(start, start + size))),
  );
  assert.equal(bytes.length, size);
  archive.set(bytes, start);
  view.setUint32(p + 16, crc(bytes), true);
  view.setUint32(local + 14, crc(bytes), true);
  return archive;
}

test("round trip through same browser-compatible byte interface; no dependency fetch", async () => {
  const f = fixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw Error("validation must not fetch");
  };
  try {
    const archive = await writeViz(f);
    assert.equal(new DataView(archive.buffer).getUint32(0, true), 0x04034b50);
    const { manifest, files } = await readViz(archive);
    const { format, schemaVersion, files: inventory, ...metadata } = manifest;
    const { files: inputFiles, ...inputMetadata } = f;
    assert.equal(format, "viz");
    assert.equal(schemaVersion, 2);
    assert.deepEqual(metadata, inputMetadata);
    assert.deepEqual(
      inventory.map((x) => x.path),
      [...inventory.map((x) => x.path)].sort(),
    );
    for (const original of inputFiles) {
      const { bytes, ...fields } = original;
      assert.deepEqual(files.get(original.path), bytes);
      assert.deepEqual(
        inventory.find((x) => x.path === original.path),
        {
          ...fields,
          sizeBytes: bytes.length,
          sha256: digest(bytes),
        },
      );
    }
    assert.deepEqual(await writeViz(f), archive);
    const { supported, issues } = inspectCapabilities(manifest, {
      entries: ["index.html"],
      modes: ["html"],
      roles: ["source", "data"],
    });
    assert.equal(supported, false);
    assert.deepEqual(issues, [
      { code: "unsupported-role", path: "assets/opaque.bin" },
    ]);
    const edited = {
      ...metadata,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Recompute inventory on save.
      files: inventory.map(({ sizeBytes, sha256, ...file }) => ({
        ...file,
        bytes:
          file.path === "chart.js" ? text("updated;") : files.get(file.path),
      })),
    };
    const roundTrip = await readViz(await writeViz(edited));
    assert.deepEqual(roundTrip.files.get("chart.js"), text("updated;"));
    assert.deepEqual(
      roundTrip.files.get("assets/opaque.bin"),
      files.get("assets/opaque.bin"),
    );
    assert.deepEqual(roundTrip.manifest.dependencies, manifest.dependencies);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("portable paths, aliases, file-directory collisions and reserved name", async () => {
  for (const path of [
    "../evil.js",
    "/evil.js",
    "a\\b.js",
    "data/POINTS.CSV",
    "Data/extra.csv",
    "data",
    "NUL.txt",
    "vizhub-export.json",
    "café.js",
    "empty//x",
    "trailing-linebreak.js\n",
  ]) {
    const f = fixture();
    f.files.push({ path, role: "source", bytes: text("x") });
    await assert.rejects(writeViz(f), fails("INVALID"));
  }
  const f = fixture();
  f.files.push({ ...f.files[0] });
  await assert.rejects(writeViz(f), fails("INVALID"));
  const archive = await writeViz(fixture());
  const { p, local } = locate(archive, "index.html");
  archive.set(text("../evil.js"), p + 46);
  archive.set(text("../evil.js"), local + 30);
  await assert.rejects(readViz(archive), fails("INVALID"));
});
test("reject nested and out-of-profile ZIP, unsupported compression, symlinks", async () => {
  const f = fixture();
  f.files.push({
    path: "inner.bin",
    role: "asset",
    bytes: Uint8Array.of(80, 75, 3, 4),
  });
  await assert.rejects(writeViz(f), fails("UNSUPPORTED"));
  for (const mutate of [
    ({ p, view }) => view.setUint16(p + 10, 8, true),
    ({ p, view }) => view.setUint16(p + 8, 1, true),
    ({ p, view }) => view.setUint32(p + 38, 0xa1ff0000, true),
    ({ p, view }) => view.setUint16(p + 30, 1, true),
  ]) {
    const a = await writeViz(fixture());
    mutate(locate(a, "index.html"));
    await assert.rejects(readViz(a), fails("UNSUPPORTED"));
  }
});
test("honor smaller bounds; reject expanded totals and increased limits", async () => {
  const f = fixture();
  const archive = await writeViz(f);
  for (const bounds of [
    { maxEntries: 2 },
    { maxArchiveBytes: 50 },
    { maxTotalBytes: 100 },
    { maxManifestBytes: 100 },
    { maxMemberBytes: 32 },
  ]) {
    await assert.rejects(readViz(archive, bounds), fails("LIMIT"));
    await assert.rejects(writeViz(f, bounds), fails("LIMIT"));
  }
  await assert.rejects(readViz(archive, { maxEntries: 513 }), fails("LIMIT"));
});
test("truncation, CRC disagreement, local-header mismatch", async () => {
  const archive = await writeViz(fixture());
  for (const cut of [0, 1, 22, archive.length - 1])
    await assert.rejects(readViz(archive.subarray(0, cut)), /ZIP/);
  const { start } = locate(archive, "index.html");
  archive[start] ^= 1;
  await assert.rejects(readViz(archive), /CRC/);
  const second = await writeViz(fixture());
  const { local, view } = locate(second, "index.html");
  view.setUint32(local + 18, 0, true);
  await assert.rejects(readViz(second), /header disagree/);
});
test("CRC-valid but corrupt manifest: digest, unknown version, old version, extensions, duplicate keys", async () => {
  for (const [transform, error] of [
    [
      (s) =>
        s.replace(
          /"sha256": "[a-f0-9]{64}"/,
          '"sha256": "' + "0".repeat(64) + '"',
        ),
      /SHA-256 mismatch/,
    ],
    [
      (s) => s.replace('"schemaVersion": 2', '"schemaVersion": 9'),
      /Unsupported viz format\/version/,
    ],
    [
      (s) => s.replace('"schemaVersion": 2', '"schemaVersion": 1'),
      /Unsupported viz format\/version/,
    ],
    [(s) => s.replace('"description"', '"x-extension"'), /Unknown field/],
    [(s) => s.replace('"attribution"', '"title"      '), /Duplicate JSON key/],
    [
      (s) => s.replace('"assets/opaque.bin"', '"assets/absent.bin"'),
      /Missing member/,
    ],
  ]) {
    const a = replaceManifest(await writeViz(fixture()), transform);
    await assert.rejects(readViz(a), error);
  }
});
test("reject unknown write fields, unpinned versions, unsafe URLs", async () => {
  const f = fixture();
  f.extra = "not silently discarded";
  await assert.rejects(writeViz(f), fails("UNSUPPORTED"));
  for (const locator of [
    "http://cdn.example.invalid/d3",
    "https://user:secret@cdn.example.invalid/x",
    "https://cdn.example.invalid/x?token=secret",
    "https://cdn.example.invalid/x#fragment",
  ]) {
    const f = fixture();
    f.dependencies[0].locator = locator;
    await assert.rejects(writeViz(f), fails("INVALID"));
  }
  const range = fixture();
  range.dependencies[0].version = "^7.9.0";
  await assert.rejects(writeViz(range), fails("INVALID"));
});
