/** Byte-only portable .viz codec. No fetching or execution. */
export type PortableVizFileRole = "source" | "data" | "asset";
export type PortableVizFile = {
  path: string;
  role: PortableVizFileRole;
  sizeBytes: number;
  sha256: string;
  mediaType?: string;
};
export type PortableVizRuntime = {
  package: "@vizhub/runtime";
  version: string;
  mode: string;
};
export type PortableVizDependency = {
  specifier: string;
  version: string;
  locator: string;
  integrity?: string;
};
export type PortableVizLimitation = { code: string; path?: string };
export type PortableVizManifest = {
  format: "viz";
  schemaVersion: 2;
  title: string;
  description?: string;
  license?: string;
  attribution?: string;
  entry: string;
  runtime: PortableVizRuntime;
  files: PortableVizFile[];
  dependencies: PortableVizDependency[];
  limitations: PortableVizLimitation[];
};
export type VizWriteInput = Omit<
  PortableVizManifest,
  "format" | "schemaVersion" | "files"
> & {
  files: (Omit<PortableVizFile, "sizeBytes" | "sha256"> & {
    bytes: Uint8Array;
  })[];
};
export type VizReadResult = {
  manifest: PortableVizManifest;
  files: Map<string, Uint8Array>;
};
export type VizLimits = {
  maxArchiveBytes: number;
  maxMemberBytes: number;
  maxTotalBytes: number;
  maxManifestBytes: number;
  maxEntries: number;
};
export const limits: Readonly<VizLimits>;
export class VizFormatError extends Error {
  readonly code: "INVALID" | "UNSUPPORTED" | "LIMIT";
  constructor(code: VizFormatError["code"], message: string);
}
export function readViz(
  bytes: Uint8Array,
  limits?: Partial<VizLimits>,
): Promise<VizReadResult>;
export function writeViz(
  input: VizWriteInput,
  limits?: Partial<VizLimits>,
): Promise<Uint8Array>;
export function inspectCapabilities(
  manifest: PortableVizManifest,
  capabilities?: {
    entries?: string[];
    modes?: string[];
    roles?: PortableVizFileRole[];
  },
): { supported: boolean; issues: PortableVizLimitation[] };
