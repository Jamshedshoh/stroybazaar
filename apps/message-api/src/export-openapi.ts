// Prints the generated OpenAPI document as YAML, or writes it to the given path (e.g. for client codegen).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stringify } from "yaml";
import { buildApi, buildDocument, resolveOptions } from "./app";
import { consoleEmail, consolePush, consoleSms } from "./providers/console";
import { notConfiguredTelegram } from "./providers/telegram";

const output = process.argv[2] && resolve(process.argv[2]);
// The document doesn't depend on which providers are set up.
const options = resolveOptions({ providers: { sms: consoleSms, email: consoleEmail, push: consolePush, telegram: notConfiguredTelegram }, serviceKeys: new Map(), publicUrl: "http://localhost:4005" });
const yaml = stringify(buildDocument(buildApi(options), options.publicUrl));

if (output) {
  writeFileSync(output, yaml);
  console.error(`Wrote ${output}`);
} else {
  process.stdout.write(yaml);
}
