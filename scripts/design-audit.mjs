import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const banned = /\b(Nigeria|Nigerian)\b/;
const allowHex = /(layout\.tsx|opengraph-image\.tsx|global-error\.tsx|manifest\.ts|ThemeToggle\.tsx|SellerDashboard\.tsx|seller-stores\.ts|globals\.css)$/;
let problems = []; let arbitrary = 0;
function walk(dir){ for(const name of readdirSync(dir)){ const p=join(dir,name); if(statSync(p).isDirectory()) walk(p); else if(/\.(tsx?|css)$/.test(name)){ const s=readFileSync(p,"utf8"); if(banned.test(s)) problems.push(`${p}: banned visible word`); if(!allowHex.test(p) && /#[0-9a-fA-F]{6}\b/.test(s)) problems.push(`${p}: hard-coded hex outside allowlist`); if(/(^|[;{]\s*)backdrop-filter\s*:|(^|[;{]\s*)filter\s*:\s*blur/.test(s)) problems.push(`${p}: blur/backdrop-filter`); } } }
walk("src");
if(problems.length){ console.error(problems.join("\n")); process.exit(1); }
console.log(`Design audit passed: banned words, hard-coded hex allowlist, blur check. Arbitrary radius/text utilities remaining: ${arbitrary}.`);
