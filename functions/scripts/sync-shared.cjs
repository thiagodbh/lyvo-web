// Copia as regras puras do app (services/*.ts e types.ts) para functions/src/shared,
// para o servidor (WhatsApp) responder exatamente como o app. Roda antes de cada build.
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const out = path.resolve(__dirname, "..", "src", "shared");
fs.mkdirSync(out, { recursive: true });
const files = [["services/assistantQuery.ts", "assistantQuery.ts"], ["services/goals.ts", "goals.ts"], ["services/subscriptions.ts", "subscriptions.ts"], ["services/categories.ts", "categories.ts"], ["types.ts", "types.ts"]];
for (const [src, dst] of files) {
  const code = fs.readFileSync(path.join(root, src), "utf8").replace(/from '\.\.\/types'/g, "from './types'").replace(/from "\.\.\/types"/g, 'from "./types"');
  fs.writeFileSync(path.join(out, dst), `// GERADO por scripts/sync-shared.cjs a partir de ${src}. Não edite aqui.\n// @ts-nocheck\n${code}`);
}
console.log("shared: " + files.length + " arquivos");
