/**
 * Wire types for the editable .viz archive. All values are JSON data.
 * These declarations do not validate untrusted input or imply runnable,
 * offline, or authorized content. Consumers must validate actual archive
 * paths, member sizes, digests, pins and limits before trusting a manifest.
 */
export type PortableVizFileRole = "source" | "data" | "asset";

export type PortableVizFile = {
  path: string;
  role: PortableVizFileRole;
  sizeBytes: number;
  /** Lowercase hex SHA-256 of the original, uncompressed payload bytes. */
  sha256: string;
  mediaType?: string;
};

export type PortableVizRuntime = {
  package: "@vizhub/runtime";
  /** Exact installed package version, not a range or latest tag. */
  version: string;
  /** Runtime entry/resolution mode; separate from the package version. */
  mode: string;
};

export type PortableVizDependency = {
  specifier: string;
  version: string;
  /** Pinned locator, not a credential, signed URL or embedded module. */
  locator: string;
  integrity?: string;
};

export type PortableVizLimitation = {
  code: string;
  /** Affected authored file, not a credential-bearing external URL. */
  path?: string;
};

export type PortableVizManifest = {
  format: "viz";
  schemaVersion: 1;
  title: string;
  description?: string;
  /** Omit an unspecified license. Absence never grants a license. */
  license?: string;
  attribution?: string;
  entry: string;
  runtime: PortableVizRuntime;
  files: PortableVizFile[];
  dependencies: PortableVizDependency[];
  limitations: PortableVizLimitation[];
};
