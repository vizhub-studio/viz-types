/* global TextEncoder, TextDecoder, URL */
// MIT; a byte-only reader/writer for the portable viz ZIP32 storage profile.
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const MANIFEST = "vizhub-export.json";
export const limits = Object.freeze({
  maxArchiveBytes: 26 * 1024 * 1024,
  maxMemberBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  maxManifestBytes: 1024 * 1024,
  maxEntries: 512,
});

export class VizFormatError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "VizFormatError";
    this.code = code;
  }
}
function requireThat(ok, code, message) {
  if (!ok) throw new VizFormatError(code, message);
}
function bounded(overrides = {}) {
  for (const [key, value] of Object.entries(overrides)) {
    requireThat(
      Object.hasOwn(limits, key) &&
        Number.isSafeInteger(value) &&
        value > 0 &&
        value <= limits[key],
      "LIMIT",
      "Limits may only be lowered",
    );
  }
  return { ...limits, ...overrides };
}
const invalid = (ok, message) => requireThat(ok, "INVALID", message);
const unsupported = (ok, message) => requireThat(ok, "UNSUPPORTED", message);
const within = (ok, message) => requireThat(ok, "LIMIT", message);
function byteArray(bytes) {
  invalid(bytes instanceof Uint8Array, "Expected Uint8Array");
  return bytes;
}
function utf8(bytes) {
  try {
    return decoder.decode(bytes);
  } catch {
    throw new VizFormatError("INVALID", "Invalid UTF-8");
  }
}
function pathOK(path) {
  invalid(
    typeof path === "string" && path.length <= 240 && path.length > 0,
    "Invalid path length or type",
  );
  for (const part of path.split("/")) {
    invalid(
      part.length > 0 &&
        !/[^a-z0-9_.-]/i.test(part) &&
        part !== "." &&
        part !== ".." &&
        !part.endsWith(".") &&
        !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
      "Nonportable path: " + path,
    );
  }
}
function uniquePaths(paths) {
  // Compare directories as well as files: A/x and a/y are aliases.
  const seen = new Map();
  for (const path of paths) {
    pathOK(path);
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const spelling = parts.slice(0, i).join("/");
      const key = spelling.toLowerCase();
      const file = i === parts.length;
      const prior = seen.get(key);
      invalid(
        !prior || (!file && !prior.file && prior.spelling === spelling),
        "Duplicate, case alias, or file/directory collision: " + path,
      );
      seen.set(key, { spelling, file });
    }
  }
}
function object(value, required, optional = []) {
  invalid(
    value && typeof value === "object" && !Array.isArray(value),
    "Expected object",
  );
  for (const k of required)
    invalid(Object.hasOwn(value, k), "Missing field: " + k);
  for (const k of Object.keys(value))
    unsupported(
      required.includes(k) || optional.includes(k),
      "Unknown field (would be lost on save): " + k,
    );
}
function str(value, label, allowEmpty = false) {
  invalid(
    typeof value === "string" && (allowEmpty || value.trim().length > 0),
    "Invalid " + label,
  );
  // Disallow unpaired surrogates in metadata.
  invalid(utf8(encoder.encode(value)) === value, "Non-UTF-8 " + label);
}
function optionalStrings(value, keys) {
  for (const k of keys) if (Object.hasOwn(value, k)) str(value[k], k, true);
}
function exactVersion(v) {
  if (v.trim() !== v) return false;
  if (/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v)) return true;
  const match =
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      v,
    );
  return Boolean(
    match &&
    (!match[1] || match[1].split(".").every((id) => !/^0\d+$/.test(id))),
  );
}
function pinnedLocator(value) {
  str(value, "locator");
  let url;
  try {
    url = new URL(value);
  } catch {
    invalid(false, "Dependency locator must be an HTTPS URL");
  }
  invalid(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !value.includes("?") &&
      !value.includes("#") &&
      url.href === value,
    "Dependency locator must be canonical HTTPS without userinfo, query or fragment",
  );
}
function validateManifest(m) {
  invalid(m && typeof m === "object" && !Array.isArray(m), "Invalid manifest");
  unsupported(
    m.format === "viz" && m.schemaVersion === 2,
    "Unsupported viz format/version; expected viz schemaVersion 2",
  );
  object(
    m,
    [
      "format",
      "schemaVersion",
      "title",
      "entry",
      "runtime",
      "dependencies",
      "limitations",
      "files",
    ],
    ["description", "license", "attribution"],
  );
  str(m.title, "title");
  optionalStrings(m, ["description", "license", "attribution"]);
  pathOK(m.entry);
  object(m.runtime, ["package", "version", "mode"]);
  invalid(m.runtime.package === "@vizhub/runtime", "Invalid Runtime package");
  str(m.runtime.version, "Runtime version");
  invalid(
    exactVersion(m.runtime.version),
    "Runtime version must be an exact version or immutable revision",
  );
  str(m.runtime.mode, "Runtime mode");
  invalid(Array.isArray(m.files), "Invalid file inventory");
  for (const f of m.files) {
    object(f, ["path", "role", "sizeBytes", "sha256"], ["mediaType"]);
    pathOK(f.path);
    invalid(["source", "data", "asset"].includes(f.role), "Invalid file role");
    invalid(
      Number.isSafeInteger(f.sizeBytes) && f.sizeBytes >= 0,
      "Invalid file byte length",
    );
    invalid(
      typeof f.sha256 === "string" &&
        f.sha256.length === 64 &&
        /^[a-f0-9]{64}$/.test(f.sha256),
      "Invalid SHA-256",
    );
    optionalStrings(f, ["mediaType"]);
  }
  uniquePaths([MANIFEST, ...m.files.map((f) => f.path)]);
  const inventory = new Map(m.files.map((f) => [f.path, f]));
  invalid(
    inventory.get(m.entry)?.role === "source",
    "Entry must be inventoried source",
  );
  invalid(Array.isArray(m.dependencies), "Invalid dependency inventory");
  for (const d of m.dependencies) {
    object(d, ["specifier", "version", "locator"], ["integrity"]);
    str(d.specifier, "specifier");
    str(d.version, "dependency version");
    invalid(
      exactVersion(d.version),
      "Dependency version must be exact or immutable",
    );
    pinnedLocator(d.locator);
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(d.specifier))
      pinnedLocator(d.specifier);
    optionalStrings(d, ["integrity"]);
  }
  invalid(Array.isArray(m.limitations), "Invalid limitations");
  for (const l of m.limitations) {
    object(l, ["code"], ["path"]);
    str(l.code, "limitation code");
    if (Object.hasOwn(l, "path")) {
      pathOK(l.path);
      invalid(inventory.has(l.path), "Limitation path is not inventoried");
    }
  }
}

// Validate JSON duplicate keys (including escaped aliases) before JSON.parse.
// Lexical walk with bounded nesting; JSON.parse performs full syntax checking.
function parseManifest(bytes) {
  const raw = utf8(bytes);
  let pos = 0;
  const skip = () => {
    while (/\s/.test(raw[pos] || "") && pos < raw.length) pos++;
  };
  function quoted() {
    skip();
    invalid(raw[pos] === '"', "Expected JSON string");
    const start = pos++;
    while (pos < raw.length) {
      const char = raw[pos++];
      if (char === "\\") pos++;
      else if (char === '"') return JSON.parse(raw.slice(start, pos));
    }
    invalid(false, "Unterminated JSON string");
  }
  function value(depth) {
    invalid(depth <= 16, "Manifest nesting too deep");
    skip();
    if (raw[pos] === "{") {
      pos++;
      skip();
      const keys = new Set();
      if (raw[pos] !== "}") {
        for (;;) {
          const k = quoted();
          invalid(!keys.has(k), "Duplicate JSON key: " + k);
          keys.add(k);
          skip();
          invalid(raw[pos++] === ":", "Expected JSON colon");
          value(depth + 1);
          skip();
          if (raw[pos] !== ",") break;
          pos++;
        }
      }
      invalid(raw[pos++] === "}", "Expected JSON object end");
    } else if (raw[pos] === "[") {
      pos++;
      skip();
      if (raw[pos] !== "]") {
        for (;;) {
          value(depth + 1);
          skip();
          if (raw[pos] !== ",") break;
          pos++;
        }
      }
      invalid(raw[pos++] === "]", "Expected JSON array end");
    } else if (raw[pos] === '"') quoted();
    else {
      const start = pos;
      while (pos < raw.length && !/[\s,}\]]/.test(raw[pos])) pos++;
      invalid(pos > start, "Expected JSON value");
    }
  }
  try {
    value(0);
    skip();
    invalid(pos === raw.length, "Unexpected trailing JSON");
    return JSON.parse(raw);
  } catch (error) {
    if (error instanceof VizFormatError) throw error;
    throw new VizFormatError("INVALID", "Invalid JSON manifest");
  }
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[i] = c;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function sha256(bytes) {
  unsupported(
    globalThis.crypto?.subtle,
    "Web Crypto SHA-256 required (secure context or Node 20+)",
  );
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest("SHA-256", bytes),
  );
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
function rejectNested(path, bytes) {
  unsupported(
    !/\.(?:zip|viz|jar|apk|epub|rar|7z|tar|tgz|gz|bz2|xz)$/i.test(path) &&
      !(
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        ((bytes[2] === 3 && bytes[3] === 4) ||
          (bytes[2] === 5 && bytes[3] === 6))
      ),
    "Nested archive is outside the supported profile: " + path,
  );
}
function checkMember(path, size, lim) {
  within(size <= lim.maxMemberBytes, "Member exceeds byte limit: " + path);
  if (path === MANIFEST)
    within(size <= lim.maxManifestBytes, "Manifest exceeds byte limit");
}

function unzipStored(input, lim) {
  byteArray(input);
  within(input.length <= lim.maxArchiveBytes, "Archive exceeds byte limit");
  // Snapshot prevents a caller mutating the archive during asynchronous digest checks.
  const bytes = new Uint8Array(input);
  const view = new DataView(bytes.buffer);
  function range(offset, length, end = bytes.length) {
    invalid(
      Number.isSafeInteger(offset) &&
        offset >= 0 &&
        length >= 0 &&
        offset + length <= end,
      "Truncated or invalid ZIP range",
    );
  }
  const u16 = (p) => view.getUint16(p, true);
  const u32 = (p) => view.getUint32(p, true);
  invalid(bytes.length >= 22, "Missing ZIP end record");
  const end = bytes.length - 22;
  unsupported(
    u32(end) === 0x06054b50,
    "ZIP32 without trailing comment required",
  );
  unsupported(
    u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 20) === 0,
    "Multi-disk or commented ZIP unsupported",
  );
  const count = u16(end + 10);
  unsupported(
    count === u16(end + 8) && count !== 65535,
    "ZIP64 or multi-disk ZIP unsupported",
  );
  within(count <= lim.maxEntries, "Too many ZIP members");
  const central = u32(end + 16),
    centralSize = u32(end + 12);
  invalid(central + centralSize === end, "Invalid ZIP central directory");
  const records = [];
  let p = central,
    total = 0;
  for (let i = 0; i < count; i++) {
    range(p, 46, end);
    invalid(u32(p) === 0x02014b50, "Invalid central header");
    const madeBy = u16(p + 4),
      needed = u16(p + 6),
      flags = u16(p + 8);
    unsupported(
      needed <= 20 && (flags === 0 || flags === 0x800) && u16(p + 10) === 0,
      "Only stored, unencrypted ZIP32 entries without descriptors are supported",
    );
    const crc = u32(p + 16),
      size = u32(p + 24),
      n = u16(p + 28);
    invalid(size === u32(p + 20), "Stored ZIP sizes disagree");
    unsupported(
      u16(p + 30) === 0 && u16(p + 32) === 0 && u16(p + 34) === 0,
      "ZIP extras, comments and multi-disk entries unsupported",
    );
    const attrs = u32(p + 38),
      mode = (attrs >>> 16) & 0xf000;
    // Only DOS and Unix creator platforms. Unix may omit mode or assert regular file.
    unsupported(
      madeBy >>> 8 === 0 || madeBy >>> 8 === 3,
      "ZIP creator platform unsupported",
    );
    unsupported(
      (attrs & 0x18) === 0 && (mode === 0 || mode === 0x8000),
      "Directory or special ZIP member unsupported",
    );
    range(p + 46, n, end);
    const path = utf8(bytes.subarray(p + 46, p + 46 + n));
    pathOK(path);
    checkMember(path, size, lim);
    total += size;
    within(total <= lim.maxTotalBytes, "Total expanded byte limit exceeded");
    records.push({
      path,
      flags,
      needed,
      crc,
      size,
      offset: u32(p + 42),
      time: u16(p + 12),
      date: u16(p + 14),
    });
    p += 46 + n;
  }
  invalid(p === end, "Unaccounted central directory bytes");
  uniquePaths(records.map((r) => r.path));
  // Local members must account for every byte, with no overlaps or hidden records.
  records.sort((a, b) => a.offset - b.offset);
  let next = 0;
  const members = new Map();
  for (const r of records) {
    p = r.offset;
    invalid(p === next, "Overlapping or unaccounted local members");
    range(p, 30, central);
    invalid(
      u32(p) === 0x04034b50 &&
        u16(p + 4) === r.needed &&
        u16(p + 6) === r.flags &&
        u16(p + 8) === 0 &&
        u16(p + 10) === r.time &&
        u16(p + 12) === r.date &&
        u32(p + 14) === r.crc &&
        u32(p + 18) === r.size &&
        u32(p + 22) === r.size &&
        u16(p + 28) === 0,
      "Local and central ZIP header disagree",
    );
    const n = u16(p + 26);
    range(p + 30, n, central);
    invalid(
      utf8(bytes.subarray(p + 30, p + 30 + n)) === r.path,
      "Local ZIP name mismatch",
    );
    const start = p + 30 + n;
    range(start, r.size, central);
    const payload = bytes.subarray(start, start + r.size);
    invalid(crc32(payload) === r.crc, "ZIP CRC mismatch: " + r.path);
    rejectNested(r.path, payload);
    members.set(r.path, payload);
    next = start + r.size;
  }
  invalid(next === central, "Unaccounted local ZIP bytes");
  return members;
}

function zipStored(members, lim) {
  within(members.size <= lim.maxEntries, "Too many ZIP members");
  uniquePaths([...members.keys()]);
  let total = 0,
    localSize = 0,
    centralSize = 0;
  const records = [];
  for (const [path, bytes] of members) {
    checkMember(path, bytes.length, lim);
    rejectNested(path, bytes);
    total += bytes.length;
    within(total <= lim.maxTotalBytes, "Total expanded byte limit exceeded");
    const name = encoder.encode(path);
    records.push({ bytes, name, offset: localSize, crc: crc32(bytes) });
    localSize += 30 + name.length + bytes.length;
    centralSize += 46 + name.length;
  }
  within(
    localSize + centralSize + 22 <= lim.maxArchiveBytes,
    "Archive exceeds byte limit",
  );
  const result = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(result.buffer);
  const u16 = (p, v) => view.setUint16(p, v, true);
  const u32 = (p, v) => view.setUint32(p, v, true);
  let central = localSize;
  for (const r of records) {
    const p = r.offset,
      c = central,
      n = r.name.length,
      size = r.bytes.length;
    u32(p, 0x04034b50);
    u16(p + 4, 20);
    u16(p + 6, 0x800);
    u16(p + 12, 33); // DOS 1980-01-01
    u32(p + 14, r.crc);
    u32(p + 18, size);
    u32(p + 22, size);
    u16(p + 26, n);
    result.set(r.name, p + 30);
    result.set(r.bytes, p + 30 + n);
    u32(c, 0x02014b50);
    u16(c + 4, 0x314);
    u16(c + 6, 20);
    u16(c + 8, 0x800);
    u16(c + 14, 33);
    u32(c + 16, r.crc);
    u32(c + 20, size);
    u32(c + 24, size);
    u16(c + 28, n);
    u32(c + 38, 0x81a40000);
    u32(c + 42, p);
    result.set(r.name, c + 46);
    central += 46 + n;
  }
  u32(central, 0x06054b50);
  u16(central + 8, records.length);
  u16(central + 10, records.length);
  u32(central + 12, centralSize);
  u32(central + 16, localSize);
  return result;
}

export async function readViz(input, overrides) {
  const lim = bounded(overrides);
  const members = unzipStored(input, lim);
  invalid(members.has(MANIFEST), "Missing root vizhub-export.json");
  const manifest = parseManifest(members.get(MANIFEST));
  validateManifest(manifest);
  invalid(
    members.size === manifest.files.length + 1,
    "Unlisted or missing ZIP members",
  );
  const files = new Map();
  for (const f of manifest.files) {
    const bytes = members.get(f.path);
    invalid(
      bytes && bytes.length === f.sizeBytes,
      "Missing member or byte length mismatch: " + f.path,
    );
    invalid((await sha256(bytes)) === f.sha256, "SHA-256 mismatch: " + f.path);
    files.set(f.path, new Uint8Array(bytes));
  }
  return { manifest, files };
}

export async function writeViz(input, overrides) {
  const lim = bounded(overrides);
  object(
    input,
    ["title", "entry", "runtime", "dependencies", "limitations", "files"],
    ["description", "license", "attribution"],
  );
  invalid(Array.isArray(input.files), "Expected input files array");
  within(input.files.length + 1 <= lim.maxEntries, "Too many ZIP members");
  // Copy caller-owned bytes before any async operation, after checking declared bounds.
  let total = 0;
  const payloads = [];
  for (const f of input.files) {
    object(f, ["path", "role", "bytes"], ["mediaType"]);
    pathOK(f.path);
    byteArray(f.bytes);
    checkMember(f.path, f.bytes.length, lim);
    rejectNested(f.path, f.bytes);
    total += f.bytes.length;
    within(total <= lim.maxTotalBytes, "Total expanded byte limit exceeded");
    payloads.push({ ...f, bytes: new Uint8Array(f.bytes) });
  }
  uniquePaths([MANIFEST, ...payloads.map((f) => f.path)]);
  payloads.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  // Normalize metadata through JSON; validate before writing, including any optional keys.
  const manifest = {
    format: "viz",
    schemaVersion: 2,
    ...input,
    files: payloads.map(({ bytes, ...f }) => ({
      ...f,
      sizeBytes: bytes.length,
      sha256: "0".repeat(64),
    })),
  };
  validateManifest(manifest);
  const snapshot = JSON.parse(JSON.stringify(manifest));
  // Each hash replaces a fixed-width placeholder. Reject oversized metadata before digest work.
  const initial = encoder.encode(JSON.stringify(snapshot, null, 2) + "\n");
  checkMember(MANIFEST, initial.length, lim);
  within(
    total + initial.length <= lim.maxTotalBytes,
    "Total expanded byte limit exceeded",
  );
  for (let i = 0; i < payloads.length; i++)
    snapshot.files[i].sha256 = await sha256(payloads[i].bytes);
  const members = new Map([
    [MANIFEST, encoder.encode(JSON.stringify(snapshot, null, 2) + "\n")],
  ]);
  for (const f of payloads) members.set(f.path, f.bytes);
  return zipStored(members, lim);
}

// Consumer-specific checks never read, install, or fetch dependencies.
export function inspectCapabilities(manifest, { entries, modes, roles } = {}) {
  validateManifest(manifest);
  const issues = [];
  if (entries && !entries.includes(manifest.entry))
    issues.push({ code: "unsupported-entry", path: manifest.entry });
  if (modes && !modes.includes(manifest.runtime.mode))
    issues.push({ code: "unsupported-runtime-mode", path: manifest.entry });
  if (roles)
    for (const f of manifest.files)
      if (!roles.includes(f.role))
        issues.push({ code: "unsupported-role", path: f.path });
  return { supported: issues.length === 0, issues };
}
