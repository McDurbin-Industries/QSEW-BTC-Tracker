#!/usr/bin/env node
// build_michigan_outline.mjs
//
// Builds founder-map-data.js: the flat outline of Michigan for the founder map
// (Part A of CONTRACT.md).
//
// It reads the state boundaries that ship inside the npm package us-atlas
// (U.S. Census Bureau cartographic boundary files), picks Michigan, flattens
// longitude/latitude to the map's x/z units, drops the specks, cuts each
// outline into triangles and writes everything out as one classic script.
//
// Run:   node scripts/build_michigan_outline.mjs --out=founder-map-data.js   (from the top folder of the site)
// Needs: npm install --no-save us-atlas@3.0.1 topojson-client earcut   (Node 22; run it in the top folder first)
//
// Nothing here downloads anything, and nothing is drawn by hand: every number
// in the output comes from the us-atlas file.

import { readFileSync, writeFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import earcut from "earcut";

const require = createRequire(import.meta.url);
const { feature } = require("topojson-client");

// ---------------------------------------------------------------- settings

const STATE_ID = "26"; // FIPS code for Michigan
const STATE_NAME = "Michigan";
const ATLAS_VERSION = "3.0.1"; // the version named in the output's "source" text
const SOURCE = "U.S. Census Bureau cartographic boundary files, via us-atlas 3.0.1 (ISC licence)";

const MAP_SIZE = 100; // the larger of width and height, in map units
const MIN_RING_AREA = 0.15; // outlines smaller than this (square units) are dropped
const MAX_FILE_BYTES = 45000; // "under 45 KB"
const AREA_TOLERANCE = 0.005; // triangles must cover the outlines to within 0.5%

// The simplifier only runs when there are more vertices than MAX_VERTICES.
// The two --…-vertices switches exist so that branch can be tested; a normal
// build never passes them.
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = /^--([a-z-]+)=(.*)$/.exec(a);
    if (!m) fail(`Unknown argument "${a}". Use --out=PATH.`);
    return [m[1], m[2]];
  })
);
const MAX_VERTICES = Number(args["max-vertices"] ?? 1400);
const MIN_VERTICES = Number(args["min-vertices"] ?? 900);
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(args.out ?? resolve(HERE, "founder-map-data.js"));

function fail(message) {
  console.error("BUILD STOPPED: " + message);
  process.exit(1);
}

// ---------------------------------------------------------------- small geometry helpers
// After rounding, every point is stored as whole hundredths of a unit
// ([1234, -567] means x = 12.34, z = -5.67). Whole numbers make "are these two
// points the same" and "do these two edges cross" exact.

// Signed area of a closed outline (shoelace formula). Points are [x, z].
function signedArea(points) {
  let sum = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

// Which side of the line a->b the point c is on: >0, <0, or 0 when in line.
function side(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

// True when c (already known to be in line with a and b) lies between them.
function between(a, b, c) {
  return (
    Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1])
  );
}

// True when edge a-b and edge c-d cross or touch anywhere.
function edgesTouch(a, b, c, d) {
  const d1 = side(c, d, a);
  const d2 = side(c, d, b);
  const d3 = side(a, b, c);
  const d4 = side(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  if (d1 === 0 && between(c, d, a)) return true;
  if (d2 === 0 && between(c, d, b)) return true;
  if (d3 === 0 && between(a, b, c)) return true;
  if (d4 === 0 && between(a, b, d)) return true;
  return false;
}

// Counts places where the outlines cross or touch themselves or each other.
// A clean set of outlines gives 0. Edges that are neighbours in the same
// outline share a corner by design, so those pairs are skipped.
function countOutlineClashes(rings) {
  const edges = [];
  rings.forEach((ring, r) => {
    for (let i = 0, n = ring.length; i < n; i++) edges.push({ r, i, n, a: ring[i], b: ring[(i + 1) % n] });
  });
  let clashes = 0;
  for (let p = 0; p < edges.length; p++) {
    for (let q = p + 1; q < edges.length; q++) {
      const e = edges[p];
      const f = edges[q];
      if (e.r === f.r && (f.i === e.i + 1 || (e.i === 0 && f.i === e.n - 1))) continue;
      if (edgesTouch(e.a, e.b, f.a, f.b)) clashes++;
    }
  }
  return clashes;
}

// ---------------------------------------------------------------- Douglas-Peucker simplifier
// Only used when the outline has more than MAX_VERTICES points.

// Squared distance from point p to the edge a-b.
function distToEdgeSquared(p, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const ex = p[0] - (a[0] + t * dx);
  const ez = p[1] - (a[1] + t * dz);
  return ex * ex + ez * ez;
}

// Marks which points of the open run points[first..last] to keep: the point
// farthest from the straight line first->last stays if it is farther than the
// tolerance, and then the same question is asked of the two halves.
function markKept(points, first, last, tolerance2, keep) {
  const todo = [[first, last]];
  while (todo.length) {
    const [a, b] = todo.pop();
    let worst = -1;
    let worstDist = tolerance2;
    for (let i = a + 1; i < b; i++) {
      const d = distToEdgeSquared(points[i], points[a], points[b]);
      if (d > worstDist) {
        worstDist = d;
        worst = i;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      todo.push([a, worst], [worst, b]);
    }
  }
}

// Simplifies one closed outline. A closed outline has no natural start and
// end, so it is split at point 0 and at the point farthest from point 0, and
// each half is simplified as an open line.
function simplifyRing(ring, tolerance) {
  const n = ring.length;
  if (n <= 4) return ring;
  let far = 1;
  let farDist = -1;
  for (let i = 1; i < n; i++) {
    const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2;
    if (d > farDist) {
      farDist = d;
      far = i;
    }
  }
  const closed = ring.concat([ring[0]]);
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = keep[n] = 1;
  markKept(closed, 0, far, tolerance * tolerance, keep);
  markKept(closed, far, n, tolerance * tolerance, keep);
  const out = ring.filter((_, i) => keep[i]);
  if (out.length >= 3) return out;
  // Never let an outline collapse to a line: keep the point farthest from the split line too.
  let third = -1;
  let thirdDist = -1;
  for (let i = 1; i < n; i++) {
    if (i === far) continue;
    const d = distToEdgeSquared(ring[i], ring[0], ring[far]);
    if (d > thirdDist) {
      thirdDist = d;
      third = i;
    }
  }
  return [0, far, third].sort((a, b) => a - b).map((i) => ring[i]);
}

// Finds the smallest tolerance that brings the total down to MAX_VERTICES or
// fewer (so as much detail as possible survives), by halving the search range.
function simplifyToBudget(rings) {
  const count = (list) => list.reduce((sum, ring) => sum + ring.length, 0);
  const at = (tolerance) => rings.map((ring) => simplifyRing(ring, tolerance));
  let low = 0;
  let high = 1; // in hundredths of a unit
  while (count(at(high)) > MAX_VERTICES) {
    high *= 2;
    if (high > 1e6) fail("The simplifier could not get under " + MAX_VERTICES + " vertices.");
  }
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (count(at(mid)) > MAX_VERTICES) low = mid;
    else high = mid;
  }
  const result = at(high);
  const total = count(result);
  if (total < MIN_VERTICES || total > MAX_VERTICES) {
    fail(`The simplifier landed on ${total} vertices, outside ${MIN_VERTICES}-${MAX_VERTICES}.`);
  }
  return { rings: result, tolerance: high / 100 };
}

// ---------------------------------------------------------------- 1. read Michigan

const atlasPackage = require("us-atlas/package.json");
if (atlasPackage.version !== ATLAS_VERSION) {
  fail(`Expected us-atlas ${ATLAS_VERSION} but found ${atlasPackage.version}. The "source" text would be wrong.`);
}
const atlasPath = require.resolve("us-atlas/states-10m.json");
const topology = JSON.parse(readFileSync(atlasPath, "utf8"));
if (!topology.objects || !topology.objects.states) fail("states-10m.json has no 'states' object.");

const matches = topology.objects.states.geometries.filter((g) => g.id === STATE_ID);
if (matches.length !== 1) fail(`Expected exactly one state with id "${STATE_ID}", found ${matches.length}.`);
const state = feature(topology, matches[0]);
if (!state.properties || state.properties.name !== STATE_NAME) {
  fail(`State id "${STATE_ID}" is named "${state.properties && state.properties.name}", not "${STATE_NAME}".`);
}

let polygons;
if (state.geometry.type === "MultiPolygon") polygons = state.geometry.coordinates;
else if (state.geometry.type === "Polygon") polygons = [state.geometry.coordinates];
else fail(`Unexpected geometry type "${state.geometry.type}".`);

// Each polygon is [outer outline, hole, hole, ...]. Holes are dropped (and counted).
const outerRings = polygons.map((polygon) => polygon[0]);
const holesDropped = polygons.reduce((sum, polygon) => sum + polygon.length - 1, 0);

// ---------------------------------------------------------------- 2. flatten lon/lat to x/z

let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
for (const ring of outerRings) {
  for (const [lon, lat] of ring) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) fail("Found a coordinate that is not a number.");
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
}

// The three projection numbers are rounded to 6 decimals first and the rounded
// values are the ones used, so the formula printed in the output file gives
// exactly the same x/z as this script did.
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const lon0 = round6((minLon + maxLon) / 2);
const lat0 = round6((minLat + maxLat) / 2);
const cosLat0 = Math.cos((lat0 * Math.PI) / 180);
const widthDegrees = (maxLon - minLon) * cosLat0;
const heightDegrees = maxLat - minLat;
const k = round6(MAP_SIZE / Math.max(widthDegrees, heightDegrees));

const project = ([lon, lat]) => [(lon - lon0) * cosLat0 * k, -(lat - lat0) * k];

// ---------------------------------------------------------------- 3. keep the real land, drop the specks

const kept = [];
const dropped = [];
for (const ring of outerRings) {
  const flat = ring.map(project);
  const area = Math.abs(signedArea(flat));
  const lons = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  const info = {
    flat,
    area,
    sourcePoints: ring.length,
    centreLon: (Math.min(...lons) + Math.max(...lons)) / 2,
    centreLat: (Math.min(...lats) + Math.max(...lats)) / 2,
  };
  (area >= MIN_RING_AREA ? kept : dropped).push(info);
}
if (kept.length === 0) fail("No outline is larger than " + MIN_RING_AREA + " square units.");
kept.sort((a, b) => b.area - a.area); // biggest first, so the two peninsulas lead

// ---------------------------------------------------------------- 4. round to 2 decimals, tidy up

let rings = kept.map(({ flat }) => {
  const out = [];
  for (const [x, z] of flat) {
    const point = [Math.round(x * 100), Math.round(z * 100)]; // whole hundredths
    const last = out[out.length - 1];
    if (last && last[0] === point[0] && last[1] === point[1]) continue; // same as the point before
    out.push(point);
  }
  // The source repeats the first point at the end to close the outline; the contract does not.
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < 3) fail("An outline collapsed to fewer than 3 points after rounding.");
  return out;
});

// ---------------------------------------------------------------- 5. simplify only if there are too many points

const countVertices = (list) => list.reduce((sum, ring) => sum + ring.length, 0);
const verticesBefore = countVertices(rings);
let simplifyNote = `not needed (${verticesBefore} vertices is not over ${MAX_VERTICES}); shape left alone`;
if (verticesBefore > MAX_VERTICES) {
  const result = simplifyToBudget(rings);
  rings = result.rings;
  simplifyNote = `Douglas-Peucker, tolerance ${result.tolerance.toFixed(4)} units: ${verticesBefore} -> ${countVertices(rings)} vertices`;
}

// Give every outline the same direction: counter-clockwise when seen from
// above with north at the top (x to the right, z down the screen).
rings = rings.map((ring) => (signedArea(ring) > 0 ? ring.slice().reverse() : ring));

const clashes = countOutlineClashes(rings);
if (clashes > 0) fail(`The outlines cross or touch themselves in ${clashes} place(s); the triangles could not be trusted.`);

// ---------------------------------------------------------------- 6. triangles

const verts = []; // whole hundredths for now
const tris = [];
let degenerateTriangles = 0;
for (const ring of rings) {
  const base = verts.length / 2;
  const flat = ring.flat();
  const indices = earcut(flat);
  for (let i = 0; i < indices.length; i += 3) {
    let a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const turn = side(ring[a], ring[b], ring[c]);
    if (turn === 0) {
      degenerateTriangles++; // three points in a line: covers nothing, leave it out
      continue;
    }
    if (turn > 0) [b, c] = [c, b]; // make every triangle face up (+Y), like the outlines
    tris.push(base + a, base + b, base + c);
  }
  verts.push(...flat);
}

// Self-check: the triangles must cover the same area as the outlines.
const ringArea = rings.reduce((sum, ring) => sum + Math.abs(signedArea(ring)), 0) / 1e4;
let triangleArea = 0;
for (let i = 0; i < tris.length; i += 3) {
  const p = (n) => [verts[2 * n], verts[2 * n + 1]];
  triangleArea += Math.abs(side(p(tris[i]), p(tris[i + 1]), p(tris[i + 2]))) / 2;
}
triangleArea /= 1e4;
const areaError = Math.abs(triangleArea - ringArea) / ringArea;
if (!(areaError <= AREA_TOLERANCE)) {
  fail(`Triangles cover ${triangleArea.toFixed(3)} square units but the outlines enclose ${ringArea.toFixed(3)}.`);
}

// ---------------------------------------------------------------- 7. write the file

const toUnits = (list) => list.map((v) => v / 100); // hundredths -> units with 2 decimals
const xs = verts.filter((_, i) => i % 2 === 0);
const zs = verts.filter((_, i) => i % 2 === 1);
const bounds = {
  minX: Math.min(...xs) / 100,
  maxX: Math.max(...xs) / 100,
  minZ: Math.min(...zs) / 100,
  maxZ: Math.max(...zs) / 100,
};
const width = bounds.maxX - bounds.minX;
const height = bounds.maxZ - bounds.minZ;
if (Math.round(Math.max(width, height) * 100) !== MAP_SIZE * 100) {
  fail(`The larger side is ${Math.max(width, height)} units, not ${MAP_SIZE}.`);
}

const text = [
  "/*",
  " * Founder map data: the outline of Michigan (Part A of the founder map contract).",
  " * The land of both peninsulas and the larger islands, flattened to map units:",
  " * X = east, Z = south, 100 units tall, centred on 0,0. 'proj' turns longitude/latitude into x/z.",
  " * Outlines and triangles all run counter-clockwise seen from above (triangles face up, +Y).",
  " *",
  " * Source:  U.S. Census Bureau cartographic boundary files, 2017 edition, as packaged in the",
  " *          npm module us-atlas 3.0.1 (states-10m.json, state id 26).",
  " * Licence: the Census Bureau data is a U.S. government work in the public domain;",
  " *          us-atlas is under the ISC licence, Copyright 2013-2019 Michael Bostock.",
  " *",
  " * Generated by scripts/build_michigan_outline.mjs, do not edit by hand.",
  " */",
  "window.FounderMapData = {",
  `"source":${JSON.stringify(SOURCE)},`,
  `"proj":${JSON.stringify({ lon0, lat0, k })},`,
  `"bounds":${JSON.stringify(bounds)},`,
  `"rings":${JSON.stringify(rings.map((ring) => toUnits(ring.flat())))},`,
  `"verts":${JSON.stringify(toUnits(verts))},`,
  `"tris":${JSON.stringify(tris)}`,
  "};",
  "",
].join("\n");

if (Buffer.byteLength(text, "utf8") >= MAX_FILE_BYTES) {
  fail(`The file would be ${Buffer.byteLength(text, "utf8")} bytes; the limit is ${MAX_FILE_BYTES}.`);
}
writeFileSync(OUT_PATH, text);

// ---------------------------------------------------------------- 8. report

const f2 = (v) => v.toFixed(2);
console.log(`source file        ${atlasPath}`);
console.log(`state              id ${STATE_ID}, name "${state.properties.name}", ${state.geometry.type}`);
console.log(`lon/lat box        lon ${minLon.toFixed(4)} .. ${maxLon.toFixed(4)}, lat ${minLat.toFixed(4)} .. ${maxLat.toFixed(4)}`);
console.log(`proj               lon0 ${lon0}, lat0 ${lat0}, k ${k}`);
console.log(`outlines in source ${outerRings.length} outer, ${holesDropped} holes${holesDropped ? " (holes dropped)" : ""}`);
console.log(`outlines kept      ${kept.length} (area >= ${MIN_RING_AREA} square units), biggest first:`);
kept.forEach((r, i) => {
  console.log(
    `  ring ${i}: area ${r.area.toFixed(3).padStart(9)}, ${String(rings[i].length).padStart(3)} vertices, centre lon ${r.centreLon.toFixed(2)} lat ${r.centreLat.toFixed(2)}`
  );
});
console.log(`outlines dropped   ${dropped.length} (too small):`);
dropped.forEach((r) => {
  console.log(`  area ${r.area.toFixed(3).padStart(9)}, ${r.sourcePoints - 1} vertices, centre lon ${r.centreLon.toFixed(2)} lat ${r.centreLat.toFixed(2)}`);
});
console.log(`simplify           ${simplifyNote}`);
console.log(`ring count         ${rings.length}`);
console.log(`vertex count       ${verts.length / 2}`);
console.log(`triangle count     ${tris.length / 3}${degenerateTriangles ? ` (${degenerateTriangles} zero-area triangles left out)` : ""}`);
console.log(`bounds             minX ${f2(bounds.minX)}, maxX ${f2(bounds.maxX)}, minZ ${f2(bounds.minZ)}, maxZ ${f2(bounds.maxZ)}  (width ${f2(width)}, height ${f2(height)})`);
console.log(`area check         outlines ${ringArea.toFixed(4)}, triangles ${triangleArea.toFixed(4)}, difference ${(areaError * 100).toFixed(4)}%`);
console.log(`outline clashes    ${clashes}`);
console.log(`file               ${OUT_PATH}`);
console.log(`file size          ${statSync(OUT_PATH).size} bytes`);
