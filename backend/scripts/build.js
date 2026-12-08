const { readdirSync } = require("node:fs");
const { extname, join } = require("node:path");
const { spawnSync } = require("node:child_process");

const backendRoot = join(__dirname, "..");
const javascriptFiles = [];

function collectJavaScriptFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name === "node_modules") continue;

    const filePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectJavaScriptFiles(filePath);
    } else if (entry.isFile() && extname(entry.name) === ".js") {
      javascriptFiles.push(filePath);
    }
  }
}

collectJavaScriptFiles(backendRoot);

let failed = false;
for (const filePath of javascriptFiles) {
  const result = spawnSync(process.execPath, ["--check", filePath], { stdio: "inherit" });
  if (result.error) {
    console.error(`Could not check ${filePath}: ${result.error.message}`);
    failed = true;
    break;
  }
  if (result.status !== 0) failed = true;
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log(`Backend build check passed for ${javascriptFiles.length} JavaScript files.`);
}