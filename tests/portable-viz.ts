import type { PortableVizFileRole, PortableVizManifest } from "../src";

const example = {
  format: "viz",
  schemaVersion: 1,
  title: "Local points",
  entry: "index.html",
  runtime: { package: "@vizhub/runtime", version: "5.5.0", mode: "html" },
  files: [
    {
      path: "index.html",
      role: "source",
      sizeBytes: 0,
      sha256:
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
    {
      path: "data/points.csv",
      role: "data",
      sizeBytes: 0,
      sha256:
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
  ],
  dependencies: [],
  limitations: [],
} satisfies PortableVizManifest;

// This fixture checks the type surface, not whether an empty chart renders.
const wireVersion: 1 = example.schemaVersion;
void wireVersion;

// @ts-expect-error An unknown future schema version is not a supported manifest.
const unsupported: PortableVizManifest["schemaVersion"] = 2;
void unsupported;

// @ts-expect-error Generated dependency bundles are not payload file roles.
const role: PortableVizFileRole = "library";
void role;

// @ts-expect-error A portable document is not a Studio ACL or account object.
type NoAccount = PortableVizManifest["ownerId"];
export type { NoAccount };
