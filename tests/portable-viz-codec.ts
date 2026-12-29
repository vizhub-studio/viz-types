import type {
  PortableVizManifest as SharedManifest,
  PortableVizFile as SharedFile,
  PortableVizRuntime as SharedRuntime,
  PortableVizDependency as SharedDependency,
  PortableVizLimitation as SharedLimitation,
} from "../src";
import type {
  PortableVizManifest as CodecManifest,
  PortableVizFile as CodecFile,
  PortableVizRuntime as CodecRuntime,
  PortableVizDependency as CodecDependency,
  PortableVizLimitation as CodecLimitation,
} from "../packages/viz-format/index.js";

// Lock the standalone codec declaration to the wire types in both directions.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type CodecTypeParity = [
  Assert<Equal<SharedManifest, CodecManifest>>,
  Assert<Equal<SharedFile, CodecFile>>,
  Assert<Equal<SharedRuntime, CodecRuntime>>,
  Assert<Equal<SharedDependency, CodecDependency>>,
  Assert<Equal<SharedLimitation, CodecLimitation>>,
];
