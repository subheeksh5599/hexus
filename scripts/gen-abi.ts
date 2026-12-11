// Regenerates shared/abi.ts from the forge build output. Run after `forge build` in contracts/.
import { readFileSync, writeFileSync } from "node:fs";
const out = JSON.parse(readFileSync(new URL("../contracts/out/Hexus.sol/Hexus.json", import.meta.url), "utf8"));
writeFileSync(
  new URL("../shared/abi.ts", import.meta.url),
  `// Generated from contracts/out by scripts/gen-abi.ts (forge build). Do not edit.\nexport const hexusAbi = ${JSON.stringify(out.abi, null, 1)} as const;\n`,
);
console.log(`shared/abi.ts: ${out.abi.length} items`);
