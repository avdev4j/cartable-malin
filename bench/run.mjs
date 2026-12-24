// Lancer : npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state, puis node bench/run.mjs 20
// Affiche les lignes lues et écrites par appel (scénario : bench/scenario.mjs ; 20 = nombre de guides de fond).
import { runScenario } from "./scenario.mjs";

const { rows } = await runScenario("http://localhost:8799", Number(process.argv[2] || 20));
console.log("appel | statut | lignes lues | lignes écrites | appels à D1");
for (const r of rows) console.log(Object.values(r).join(" | "));
