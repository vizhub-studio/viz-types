/* global TextEncoder */
// Original, generic fixture. No external IO required to read or validate.
export function fixture({ binary = true } = {}) {
  const text = (value) => new TextEncoder().encode(value);
  const files = [
    {
      path: "index.html",
      role: "source",
      bytes: text(
        '<main>Chart</main><script type="module" src="./chart.js"></script>\n',
      ),
    },
    {
      path: "chart.js",
      role: "source",
      bytes: text(
        'import * as d3 from "https://cdn.example.invalid/d3@7.9.0/index.js";\nfetch("./data/points.csv");\n',
      ),
    },
    {
      path: "data/points.csv",
      role: "data",
      bytes: text("x,y\n1,2\n3,4\n"),
      mediaType: "text/csv",
    },
  ];
  if (binary)
    files.push({
      path: "assets/opaque.bin",
      role: "asset",
      bytes: Uint8Array.of(0, 255, 128, 42, 10),
    });
  return {
    title: "Example chart",
    description: "Example source and CSV",
    license: "MIT",
    attribution: "Example author",
    entry: "index.html",
    runtime: { package: "@vizhub/runtime", version: "5.5.0", mode: "html" },
    dependencies: [
      {
        specifier: "https://cdn.example.invalid/d3@7.9.0/index.js",
        version: "7.9.0",
        locator: "https://cdn.example.invalid/d3@7.9.0/index.js",
      },
    ],
    limitations: [
      { code: "external-artifact-availability-not-verified", path: "chart.js" },
    ],
    files,
  };
}
