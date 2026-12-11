const path = require("node:path");
const { build } = require("esbuild");

// Bundle the functions entrypoint so workspace-only packages
// (@payroll/report-core) are inlined and survive Firebase's packaging step.
// Runtime deps that are installed in functions/ stay external.
build({
  entryPoints: [path.join(__dirname, "..", "src", "index.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(__dirname, "..", "lib", "index.js"),
  external: [
    "firebase-admin",
    "firebase-admin/*",
    "firebase-functions",
    "firebase-functions/*",
    "exceljs",
  ],
  sourcemap: true,
  logLevel: "info",
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
