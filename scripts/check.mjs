#!/usr/bin/env node
// Checks this repository's spec format nexus (`schema/spec.schema.json`,
// `spec-llms.txt` and `skills/`) and every shared part in `.spec`: every item
// fits the spec schema, no id is used twice, every reference resolves,
// `dependsOn` has no cycles or live-to-deprecated links, versions carry their
// history, every skill in `skills/` follows the `SKILL.md` frontmatter
// standard, and every shared part has an identity (a permanent id, its folder
// named after its title, every id in its namespace) and stands on its own,
// since a work may copy it without the others: it refers only to itself, and
// its groundwork names no other part.
//
//   bun run check   (or: npm run check)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { walk } from "./lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_SCHEMA_URL = "https://raw.githubusercontent.com/madsbuch/specs/main/schema/spec.schema.json";
const LOCAL_SCHEMA_PATH = process.env.SPEC_SCHEMA || join(ROOT, "schema", "spec.schema.json");
const LLMS_PATH = join(ROOT, "spec-llms.txt");
const SKILLS_DIR = join(ROOT, "skills");
const SPEC = join(ROOT, ".spec");
const problems = [];

if (!existsSync(LOCAL_SCHEMA_PATH)) {
  console.error(`Missing canonical schema at ${LOCAL_SCHEMA_PATH}`);
  process.exit(1);
}
const schemaText = readFileSync(LOCAL_SCHEMA_PATH, "utf8");
const schema = JSON.parse(schemaText);
if (!process.env.SPEC_SCHEMA && schema.$id !== CANONICAL_SCHEMA_URL) {
  problems.push(`schema/spec.schema.json: $id should be "${CANONICAL_SCHEMA_URL}", got "${schema.$id}".`);
}
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

// Verify `spec-llms.txt` exists at the root and embeds the exact schema and valid examples.
if (!existsSync(LLMS_PATH)) {
  problems.push("spec-llms.txt: missing from repository root.");
} else {
  const llms = readFileSync(LLMS_PATH, "utf8");
  const indentedSchema = schemaText
    .trimEnd()
    .split("\n")
    .map((line) => (line !== "" ? `    ${line}` : ""))
    .join("\n");
  if (!llms.includes(indentedSchema)) {
    problems.push("spec-llms.txt: embedded `## The schema` block does not match schema/spec.schema.json.");
  }
  if (!llms.includes(CANONICAL_SCHEMA_URL)) {
    problems.push(`spec-llms.txt: does not reference ${CANONICAL_SCHEMA_URL}.`);
  }
}

// Verify every skill directory in `skills/` follows the SKILL.md standard.
let skillCount = 0;
if (existsSync(SKILLS_DIR)) {
  for (const dirName of readdirSync(SKILLS_DIR)) {
    const dirPath = join(SKILLS_DIR, dirName);
    if (!statSync(dirPath).isDirectory()) {
      problems.push(`skills/${dirName}: expected a skill folder containing SKILL.md, not a loose file.`);
      continue;
    }
    skillCount += 1;
    if (!/^[a-z][a-z0-9-]*$/.test(dirName)) {
      problems.push(`skills/${dirName}: skill folder name must be lowercase and hyphenated.`);
    }
    const skillFile = join(dirPath, "SKILL.md");
    if (!existsSync(skillFile)) {
      problems.push(`skills/${dirName}: missing SKILL.md.`);
      continue;
    }
    const content = readFileSync(skillFile, "utf8");
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(content);
    if (!match) {
      problems.push(`skills/${dirName}/SKILL.md: missing YAML frontmatter block.`);
      continue;
    }
    const frontmatter = match[1];
    const nameMatch = /^name:\s*(.+)$/m.exec(frontmatter);
    const hasDescription = /^description:\s*(?:>[-+]?|\|[-+]?|\S.+)/m.test(frontmatter);
    if (!nameMatch) {
      problems.push(`skills/${dirName}/SKILL.md: frontmatter missing required "name" field.`);
    } else if (nameMatch[1].trim().replace(/^["']|["']$/g, "") !== dirName) {
      problems.push(`skills/${dirName}/SKILL.md: frontmatter name "${nameMatch[1].trim()}" must match folder name "${dirName}".`);
    }
    if (!hasDescription) {
      problems.push(`skills/${dirName}/SKILL.md: frontmatter missing required "description" field.`);
    }
  }
}

/** An item's id: its path in .spec without .json; a folder's index.json is the folder. */
const itemId = (path) => {
  const id = path.replace(/\.json$/, "");
  return id === "index" ? "" : id.replace(/\/index$/, "");
};
/** The shared part an item belongs to: its top-level folder. */
const partOf = (id) => id.split("/")[0];

const items = new Map();
for (const path of walk(SPEC)) {
  if (!path.endsWith(".json")) continue;
  let item;
  try {
    item = JSON.parse(readFileSync(join(SPEC, path), "utf8"));
  } catch (error) {
    problems.push(`${path}: not JSON (${error.message})`);
    continue;
  }
  if (!validate(item)) problems.push(...validate.errors.map((e) => `${path}: ${e.instancePath || "/"} ${e.message}`));
  if (!path.includes("/") && path !== "index.json") problems.push(`${path}: a shared part is a folder with an index.json, not a file at the top.`);
  items.set(itemId(path), item);
}
for (const id of items.keys()) {
  if (id !== "" && !items.has(partOf(id))) problems.push(`${partOf(id)}/: a shared part needs an index.json.`);
}

// Every shared part has a permanent id of its own, and its folder is named after its title.
const slug = (title) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sharedIds = new Map();
for (const [id, item] of items) {
  if (id === "" || id.includes("/")) {
    if (item.shared !== undefined) problems.push(`${id || "(root)"}: only a shared part's own index.json has shared.`);
    continue;
  }
  if (item.shared === undefined) {
    problems.push(`${id}: a shared part's index.json has shared, with its permanent id.`);
    continue;
  }
  if (sharedIds.has(item.shared.id)) problems.push(`${id}: the permanent id ${item.shared.id} is ${sharedIds.get(item.shared.id)}'s too.`);
  sharedIds.set(item.shared.id, id);
  if (slug(item.title) !== id) problems.push(`${id}: the folder is named after the title, "${item.title}": ${slug(item.title)}.`);
  if (item.shared.logo !== undefined && !existsSync(join(SPEC, item.shared.logo))) problems.push(`${id}: the logo ${item.shared.logo} isn't there.`);
}
const namespaceOf = (id) => items.get(partOf(id))?.shared?.id;

// Groundwork is on a part's own index.json, and says what the work must be like, never which part makes it so.
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const partNames = [...sharedIds.values()].map((id) => ({ id, name: new RegExp(`\\b(${escape(items.get(id).title)}|${escape(items.get(id).shared.id)}\\.)`) }));
for (const [id, item] of items) {
  if (item.groundwork === undefined) continue;
  if (id === "" || id.includes("/")) {
    problems.push(`${id || "(root)"}: groundwork goes on a shared part's own index.json.`);
    continue;
  }
  for (const entry of item.groundwork) {
    const texts = typeof entry === "string" ? [entry] : [entry.text, ...(entry.ways ?? [])];
    for (const other of partNames) {
      if (other.id !== id && texts.some((text) => other.name.test(text))) problems.push(`${id}: groundwork names the shared part "${other.id}". Say what the work must be like instead, so any way of making it true will do.`);
    }
  }
}

const isItemDeprecated = (id) => {
  if (!items.has(id)) return false;
  if (items.get(id).deprecation !== undefined) return true;
  const segments = id.split("/");
  while (segments.length > 1) {
    segments.pop();
    const ancestor = segments.join("/");
    if (items.get(ancestor)?.deprecation !== undefined) return true;
  }
  return false;
};

// Where every story, requirement, value and identified figure is.
const owner = new Map();
const entriesById = new Map();
for (const [id, item] of items) {
  const identifiedFigures = (item.figures ?? []).filter((f) => f.id !== undefined);
  for (const entry of [...(item.stories ?? []), ...(item.requirements ?? []), ...(item.values ?? []), ...identifiedFigures]) {
    if (owner.has(entry.id)) problems.push(`${entry.id} is used twice: in "${owner.get(entry.id)}" and "${id}".`);
    else {
      owner.set(entry.id, id);
      entriesById.set(entry.id, entry);
    }
    const namespace = namespaceOf(id);
    if (id !== "" && namespace !== undefined && !entry.id.startsWith(`${namespace}.`)) problems.push(`${id} ${entry.id}: ids in this part start with "${namespace}.".`);
  }
}
const requirementsById = new Map([...items.values()].flatMap((item) => (item.requirements ?? []).map((r) => [r.id, r])));

const isEntryDeprecated = (entryId) => {
  const entry = entriesById.get(entryId);
  const at = owner.get(entryId);
  if (entry === undefined || at === undefined) return false;
  return entry.deprecation !== undefined || isItemDeprecated(at);
};

/** The item a reference leads to, or null. `#ID`, `#ID@2`, `item` or `item#ID`. */
function target(ref) {
  const [item, entry] = ref.includes("#") ? ref.split("#", 2) : [ref, undefined];
  if (entry === undefined) return items.has(item) ? { item, entryId: undefined } : null;
  const verMatch = /^(.+)@(\d+)$/.exec(entry);
  const id = verMatch ? verMatch[1] : entry;
  const at = owner.get(id);
  if (at === undefined || (item !== "" && item !== at)) return null;
  if (verMatch) {
    const req = requirementsById.get(id);
    const wanted = Number(verMatch[2]);
    if (req === undefined || wanted < 1 || wanted > (req.version ?? 1)) return null;
  }
  return { item: at, entryId: id };
}

// Directed `dependsOn` graph for cycle detection: nodeKey -> [{ toKey, label, fromWhere }]
const depEdges = new Map();
const addDepEdge = (fromKey, toKey, fromWhere) => {
  if (!depEdges.has(fromKey)) depEdges.set(fromKey, []);
  depEdges.get(fromKey).push({ toKey, fromWhere });
};

for (const [id, item] of items) {
  const where = id || "(root)";
  const itemDeprecated = isItemDeprecated(id);
  const refs = [
    ...(item.related ?? []).map((ref) => [where, ref, "related", itemDeprecated]),
    ...(item.dependsOn ?? []).map((ref) => [where, ref, "dependsOn", itemDeprecated]),
    ...(item.deprecation?.replacedBy ?? []).map((ref) => [where, ref, "replacedBy", true]),
  ];
  for (const ref of item.dependsOn ?? []) {
    const to = target(ref);
    if (to !== null) addDepEdge(`item:${id}`, to.entryId ? `#${to.entryId}` : `item:${to.item}`, where);
  }

  for (const entry of [...(item.stories ?? []), ...(item.requirements ?? []), ...(item.values ?? [])]) {
    const entryDep = entry.deprecation !== undefined || itemDeprecated;
    const fromLabel = `${where} ${entry.id}`;
    for (const ref of entry.related ?? []) refs.push([fromLabel, ref, "related", entryDep]);
    for (const ref of entry.dependsOn ?? []) {
      refs.push([fromLabel, ref, "dependsOn", entryDep]);
      const to = target(ref);
      if (to !== null) addDepEdge(`#${entry.id}`, to.entryId ? `#${to.entryId}` : `item:${to.item}`, fromLabel);
    }
    for (const ref of entry.deprecation?.replacedBy ?? []) refs.push([fromLabel, ref, "replacedBy", true]);
  }

  for (const figure of item.figures ?? []) {
    const figDep = figure.deprecation !== undefined || itemDeprecated;
    const fromLabel = figure.id ? `${where} ${figure.id}` : `${where} figure(${figure.src})`;
    const fromKey = figure.id ? `#${figure.id}` : `figure:${id}:${figure.src}`;
    for (const ref of figure.related ?? []) refs.push([fromLabel, ref, "related", figDep]);
    for (const ref of figure.dependsOn ?? []) {
      refs.push([fromLabel, ref, "dependsOn", figDep]);
      const to = target(ref);
      if (to !== null) addDepEdge(fromKey, to.entryId ? `#${to.entryId}` : `item:${to.item}`, fromLabel);
    }
    for (const ref of figure.deprecation?.replacedBy ?? []) refs.push([fromLabel, ref, "replacedBy", true]);
    if (!existsSync(join(SPEC, figure.src))) problems.push(`${where}: figure ${figure.src} isn't there.`);
  }

  for (const story of item.stories ?? []) {
    const storyDep = story.deprecation !== undefined || itemDeprecated;
    for (const ref of story.requirements ?? []) {
      refs.push([`${where} ${story.id}`, ref, "requirements", storyDep]);
      const reqId = ref.replace(/^.*#/, "").replace(/@\d+$/, "");
      if (!requirementsById.has(reqId)) {
        problems.push(`${where} ${story.id}: names ${ref}, which isn't a requirement.`);
      } else if (!storyDep && isEntryDeprecated(reqId)) {
        problems.push(`${where} ${story.id}: live story rests on deprecated requirement ${ref}.`);
      }
    }
  }

  for (const [from, ref, kind, sourceDeprecated] of refs) {
    const to = target(ref);
    if (to === null) {
      problems.push(`${from}: "${ref}" isn't in the spec.`);
      continue;
    }
    if (id !== "" && partOf(to.item) !== partOf(id)) {
      problems.push(`${from}: "${ref}" is in the shared part "${partOf(to.item)}". A shared part only refers to itself; a work that copies it may not have the other.`);
    }
    if (kind === "dependsOn" && !sourceDeprecated) {
      const targetDep = to.entryId ? isEntryDeprecated(to.entryId) : isItemDeprecated(to.item);
      if (targetDep) {
        problems.push(`${from}: live entry depends on deprecated "${ref}".`);
      }
    }
  }

  for (const r of item.requirements ?? []) {
    const versions = (r.history ?? []).map((h) => h.version).join(",");
    const expected = Array.from({ length: (r.version ?? 1) - 1 }, (_, i) => i + 1).join(",");
    if (versions !== expected) problems.push(`${where} ${r.id}: at version ${r.version ?? 1}, its history should hold versions [${expected}], not [${versions}].`);
  }

  for (const v of item.values ?? []) {
    if (v.type === "palette" && Array.isArray(v.dark) && v.dark.length !== v.value.length) {
      problems.push(`${where} ${v.id}: dark palette has ${v.dark.length} color(s), but value has ${v.value.length}.`);
    }
  }
}

// Detect cycles in `dependsOn`.
const visitState = new Map(); // 1 = visiting, 2 = visited
const stack = [];
function detectCycle(node) {
  visitState.set(node, 1);
  stack.push(node);
  for (const { toKey } of depEdges.get(node) ?? []) {
    const state = visitState.get(toKey) ?? 0;
    if (state === 1) {
      const start = stack.indexOf(toKey);
      const cycle = [...stack.slice(start), toKey].map((k) => k.replace(/^item:/, "")).join(" -> ");
      problems.push(`dependsOn cycle: ${cycle}.`);
    } else if (state === 0) {
      detectCycle(toKey);
    }
  }
  stack.pop();
  visitState.set(node, 2);
}
for (const node of depEdges.keys()) {
  if ((visitState.get(node) ?? 0) === 0) detectCycle(node);
}

for (const problem of problems) console.error(problem);
const count = (key) => [...items.values()].reduce((n, item) => n + (item[key]?.length ?? 0), 0);
console.log(`${items.size} items, ${count("requirements")} requirements, ${count("stories")} stories, ${count("values")} values, ${skillCount} skill(s): ${problems.length === 0 ? "no problems" : `${problems.length} problem(s)`}.`);
process.exit(problems.length === 0 ? 0 : 1);
