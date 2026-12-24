// Run: npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state, then node bench/run.mjs 20
// Prints the rows read and written by each call (scenario: bench/scenario.mjs; 20 = number of background guides).
import { runScenario } from "./scenario.mjs";

const { rows } = await runScenario("http://localhost:8799", Number(process.argv[2] || 20));
console.log("call | status | rows read | rows written | calls to D1");
for (const r of rows) console.log(Object.values(r).join(" | "));
