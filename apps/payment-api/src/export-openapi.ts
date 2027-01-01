// Prints the generated OpenAPI document as YAML, or writes it to the given path (e.g. for client codegen).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stringify } from "yaml";
import { buildApi, buildDocument, resolveOptions } from "./app";

const output = process.argv[2] && resolve(process.argv[2]);
const options = resolveOptions({ publicUrl: "http://localhost:4010", gateway: null });
const yaml = stringify(buildDocument(buildApi(options), options.publicUrl));

if (output) {
  writeFileSync(output, yaml);
  console.error(`Wrote ${output}`);
} else {
  process.stdout.write(yaml);
}
