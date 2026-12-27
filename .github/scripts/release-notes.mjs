import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const stable = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const sections = new Map([
  ["breaking", "Breaking Changes"],
  ["feat", "Features"],
  ["fix", "Bug Fixes"],
  ["perf", "Performance"],
  ["refactor", "Refactoring"],
  ["docs", "Documentation"],
  ["build", "Build & CI"],
  ["test", "Tests"],
  ["deps", "Dependencies"],
  ["chore", "Maintenance"],
  ["other", "Other Changes"],
]);

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

export function validate(cwd, tag, sha) {
  if (!stable.test(tag)) throw new Error(`Invalid stable release tag: ${tag}`);
  const commit = git(cwd, "rev-parse", `refs/tags/${tag}^{commit}`).trim();
  if (commit !== sha) throw new Error(`${tag} no longer points to ${sha}`);
  try {
    git(cwd, "merge-base", "--is-ancestor", commit, "refs/remotes/origin/main");
  } catch (error) {
    if (error.status !== 1) throw error;
    throw new Error(`${tag} points to ${commit}, which is not in main's history.`);
  }
}

function previousTag(cwd, tag) {
  const tags = git(cwd, "tag", "--merged", `refs/tags/${tag}`, "--list", "v*")
    .split("\n")
    .filter((name) => name !== tag && stable.test(name));
  if (!tags.length) return null;
  // Let Git choose the closest ancestor, including lightweight tags.
  return git(cwd, "describe", "--tags", "--abbrev=0", `--candidates=${tags.length}`,
    ...tags.map((name) => `--match=${name}`), `refs/tags/${tag}`).trim();
}

function escapeMarkdown(text) {
  return text.replace(/[\\`*_[\]<>~]/g, "\\$&");
}

function entry(subject, body) {
  const match = /^([a-z]+)\s*(?:\(([^)]+)\))?(!)?:\s+(.+)$/i.exec(subject);
  const [, type, scope, bang, summary] = match ?? [];
  let group = type?.toLowerCase();
  if (bang || /^BREAKING[ -]CHANGE:/m.test(body)) group = "breaking";
  else if (group === "ci") group = "build";
  else if (group === "style") group = "chore";
  else if (group === "chore" && scope === "deps") group = "deps";
  else if (!sections.has(group)) group = "other";

  const prefix = scope ? `**${escapeMarkdown(scope)}:** ` : "";
  return { group, text: prefix + escapeMarkdown(summary ?? subject) };
}

export function generate(cwd, tag, url) {
  const previous = previousTag(cwd, tag);
  const range = previous ? `refs/tags/${previous}..refs/tags/${tag}` : `refs/tags/${tag}`;
  const fields = git(cwd, "log", "--no-merges", "-z", "--format=%H%x00%s%x00%b", range, "--")
    .split("\0");
  const groups = new Map();
  for (let i = 0; i + 2 < fields.length; i += 3) {
    const hash = fields[i];
    const { group, text } = entry(fields[i + 1], fields[i + 2]);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(`- ${text} ([\`${hash.slice(0, 9)}\`](${url}/commit/${hash}))`);
  }
  const notes = [];
  for (const [key, title] of sections) {
    if (groups.has(key)) notes.push(`## ${title}\n\n${groups.get(key).join("\n")}`);
  }
  if (!notes.length) notes.push("No new non-merge commits.");
  if (previous) {
    const comparison = `${previous}...${tag}`;
    notes.push(`**Full changelog:** [${comparison}](${url}/compare/${comparison})`);
  }
  return notes.join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { TAG, GITHUB_SHA, GITHUB_SERVER_URL, GITHUB_REPOSITORY } = process.env;
  const cwd = process.cwd();
  validate(cwd, TAG, GITHUB_SHA);
  if (process.argv[2] === "generate") {
    console.log(generate(cwd, TAG, `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}`));
  } else if (process.argv[2] !== "validate") {
    throw new Error("Expected validate or generate");
  }
}
