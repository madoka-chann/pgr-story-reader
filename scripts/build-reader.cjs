// Browser entry mounted by the reader. It runs on the same document and timeline as the original stage.
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const options = {
  entryPoints: [path.join(root, "src/components/reader/library/index.tsx")],
  bundle: true, target: ["es2022"], platform: "browser", jsx: "automatic",
  external: ["/story-data/*"], format: "iife", minify: true, legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
  tsconfig: path.join(root, "tsconfig.json"),
  outfile: path.join(root, "dist", "reader", "reader.js"),
};
module.exports = options;
if (require.main === module) require("esbuild").build(options).catch(() => { process.exitCode = 1; });
