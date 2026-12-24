// Prints the generated OpenAPI document as YAML, or writes it to the given path (e.g. for client codegen).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stringify } from "yaml";
import { buildApi, buildDocument, defaultOptions } from "./app";

const output = process.argv[2] && resolve(process.argv[2]);
const options = { ...defaultOptions(), publicUrl: "http://localhost:4004" };
const yaml = stringify(buildDocument(buildApi(options), options));

if (output) {
  writeFileSync(output, yaml);
  console.error(`Wrote ${output}`);
} else {
  process.stdout.write(yaml);
}
