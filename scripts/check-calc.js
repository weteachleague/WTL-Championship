#!/usr/bin/env node
// Sanity checks for the calculator in index.html (run ./build.sh first).
// - the page script parses
// - SLOPE values match SLOPE.pdf (reference values below, computed from its formulas)
// - point values match WD Maverick's calculator logic (POINT_TABLES copied from his slope_calculator.html)
// If the creator changes his formula or tables, update REF / CREATOR_TABLES here to his new values.
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const script = src.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(script); // throws on a syntax error
const core = src.slice(src.indexOf("// ---------- Rank scale"), src.indexOf("// ---------- Storage"));
const T = new Function(core + "; return { rankToLp, lpToRank, slope, pointsFor, LEAGUES, NA1_ROWS };")();

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("FAIL", msg); } };

// Reference: Diamond 2 45 LP current, Master 180 LP peak, 412 games, 62% main champion (from the Colab Python)
// Penalties from SLOPE.pdf (Dec 2026): formula 1 −300q −600b; formulas 2 and 3 −200q −400b; no qb term.
const REF = { "1 on": -1.3662, "1 secondary": -301.3662, "1 off": -601.3662, "2 on": 15.9946, "2 secondary": -184.0054,
  "2 off": -384.0054, "3 on": 15.9946, "3 secondary": -184.0054, "3 off": -384.0054 };
const x = T.rankToLp("diamond", 2, 45), y = T.rankToLp("master", 4, 180);
for (const [k, want] of Object.entries(REF)) {
  const [fd, role] = k.split(" ");
  const got = T.slope(+fd, x, y, 412, 0.62, role).value;
  check(Math.abs(got - want) < 1e-3, `slope ${k}: got ${got.toFixed(4)} want ${want}`);
}
// Under 200 games: peak (y') replaces the current/peak blend, penalties still apply (SLOPE.pdf eq. 14, 22, 30)
for (const [k, want] of Object.entries(REF)) {
  const [fd, role] = k.split(" ");
  const blend = T.slope(+fd, x, y, 412, 0.62, role).base, expect = y + (want - blend);
  const got = T.slope(+fd, x, y, 150, 0.62, role).value;
  check(Math.abs(got - expect) < 1e-3, `under-200 ${k}: got ${got.toFixed(4)} want ${expect.toFixed(4)}`);
}

// Creator's point logic
const CREATOR_TABLES = { 1: { bottom: -400, cap: 16 }, 2: { bottom: -800, cap: 11 }, 3: { bottom: -2000, cap: 12 } };
// League-specific tables from the 2027 rulebook where they differ from the formula's table:
// EU D1 Master 375-500 LP = 12; NA D2 runs to Master 125-249 LP = 10. NA D1 uses its own pool brackets (checked below).
const LEAGUE_TABLES = { eu1: { cap: 12 }, na2: { cap: 10 } };
const creatorPoints = (div, value, league) => {
  const t = { ...CREATOR_TABLES[div], ...(league || {}) }, v = Math.round(value);
  const p = v < 0 ? Math.floor((v - t.bottom) / 100) + 1 : (-t.bottom / 100 + 1) + Math.floor(v / 125);
  return Math.max(1, Math.min(t.cap, p));
};
let n = 0;
for (const [k, L] of Object.entries(T.LEAGUES))
  if (!L.pools) for (let v = -2600; v <= 2700; v += 0.7, n++)
    check(T.pointsFor(k, v).pts === creatorPoints(L.formula, v, LEAGUE_TABLES[k]), `points ${k} @ ${v.toFixed(1)}`);
// Each league's point table on the page matches its points: bracket i (from 0) is worth i + 1
for (const [k, L] of Object.entries(T.LEAGUES)) if (!L.pools) L.table.forEach((r, i) => {
  check(T.pointsFor(k, r.min).pts === i + 1 && T.pointsFor(k, r.max - 1).pts === i + 1, `table ${k} row ${i + 1} (${r.label})`); n++;
});
// NA D1 pool brackets (Mav's proposal, 2026-12-26): every LP from -50 to 2600 against the bracket list, written out here
const NA1_REF = [[0, 249, 1, "below"], [250, 499, 3, "low"], [500, 749, 4, "low"], [750, 999, 5, "high"], [1000, 1249, 6, "high"], [1250, 1499, 7, "high"],
  [1500, 1624, 8, "gm"], [1625, 1749, 9, "gm"], [1750, 1874, 10, "gm"], [1875, 1999, 11, "gm"],
  [2000, 2099, 12, "chal"], [2100, 2199, 13, "chal"], [2200, 2299, 14, "chal"], [2300, 2399, 15, "chal"], [2400, 2500, 16, "chal"]];
for (let v = -50; v <= 2600; v++, n++) {
  const r = T.pointsFor("na1", v), b = NA1_REF.find(([lo, hi]) => v >= lo && v <= hi);
  const want = v < 0 ? { pts: 1, pool: "below", rejected: true } : b ? { pts: b[2], pool: b[3], rejected: false } : { pts: 16, pool: "chal", rejected: false, above: true };
  check(r.pts === want.pts && r.pool === want.pool && r.rejected === want.rejected && (!!r.above) === (!!want.above) && r.below === (v < 250), `na1 pools @ ${v}`);
}

console.log(fail ? `${fail} check(s) failed` : `All checks passed (${Object.keys(REF).length * 2} formula, ${n} point samples)`);
process.exit(fail ? 1 : 0);
