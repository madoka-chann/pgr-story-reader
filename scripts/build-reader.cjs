// Browser entry mounted by the reader. It runs on the same document and timeline as the original stage.
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
const parts = path.join(root, "src/components/ui");
const options = {
  entryPoints: [path.join(root, "src/components/reader/library/index.tsx")],
  bundle: true, target: ["es2022"], platform: "browser", jsx: "automatic",
  external: ["/story-data/*"], format: "iife", minify: true, legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
  // 共用的新组件（src/components/ui）的样式跟在阅读器后面，React 和普通脚本画的都用得到。每次构建都重新读。
  get footer() {
    const styles = fs.readdirSync(parts).filter(name => name.endsWith(".css")).sort().map(name => fs.readFileSync(path.join(parts, name), "utf8"));
    return styles.length ? {css: styles.join("\n").replaceAll("\r\n", "\n")} : undefined;
  },
  tsconfig: path.join(root, "tsconfig.json"),
  outfile: path.join(root, "dist", "reader", "reader.js"),
};
module.exports = options;
if (require.main === module) require("esbuild").build(options).catch(() => { process.exitCode = 1; });
