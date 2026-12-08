// Opens a backup. To only check it:   node scripts/restore.mjs backup.ebk
// To restore into an EMPTY database:   DATABASE_URL=postgres://... node scripts/restore.mjs backup.ebk --restore
import { readFileSync } from "node:fs"; import { createInterface } from "node:readline/promises"; import { unlock, restore } from "../lib/backup.js";
const rl = createInterface({ input: process.stdin, output: process.stdout }), d = unlock(readFileSync(process.argv[2]), process.env.BACKUP_PHRASE || (await rl.question("Backup phrase: "))); rl.close();
console.log("Made", d.made); for (const [t, r] of Object.entries(d.tables)) console.log(t.padEnd(16), r.length);
if (process.argv[3] === "--restore") { await restore(d); console.log("Restored."); } process.exit();
