#!/usr/bin/env node
import { readFileSync } from "node:fs";

const msgFile = process.argv[2];
if (!msgFile) process.exit(0);

const lines = readFileSync(msgFile, "utf8").trimEnd().split(/\r?\n/);

const errors = [];

const subject = lines[0];

if (!subject) {
  errors.push("Commit message is empty");
}

if (subject && subject.length > 72) {
  errors.push(`Subject exceeds 72 chars (${subject.length})`);
}

const allowedTypes = new Set([
  "build",
  "chore",
  "ci",
  "docs",
  "feat",
  "fix",
  "perf",
  "refactor",
  "revert",
  "style",
  "test",
]);

if (subject) {
  const match = subject.match(/^([a-z][a-z0-9]*)(?:\(([a-z0-9-]+)\))?(!)?: ([a-z].*)$/);
  if (!match) {
    errors.push(`Subject is not a valid conventional commit: "${subject}"`);
  } else {
    const [, type] = match;
    if (!allowedTypes.has(type)) {
      errors.push(`Subject type "${type}" is not allowed (use ${[...allowedTypes].join("|")})`);
    }
  }
}

const bodyAndFooters = lines.slice(2);
const footerPattern = /^(?:BREAKING CHANGE|[A-Za-z0-9-]+)(?:: | #)\S/;
const footerIndex = bodyAndFooters.findIndex(
  (line, i) => i > 0 && !bodyAndFooters[i - 1].trim() && footerPattern.test(line)
);
const body = footerIndex === -1 ? bodyAndFooters : bodyAndFooters.slice(0, footerIndex);

if (lines[1] !== undefined && lines[1].trim() !== "") {
  errors.push("Leave a blank line between the subject and body");
}
if (!body.some(line => /^- \S/.test(line))) {
  errors.push('Commit message body is required (use bullet points with "- ")');
}

let inBullet = false;
for (const [i, line] of body.entries()) {
  if (!line.trim()) {
    inBullet = false;
  } else if (/^- \S/.test(line)) {
    inBullet = true;
  } else if (!inBullet || !/^ {2}\S/.test(line)) {
    errors.push(`Line ${i + 3} must start a bullet or continue one with two spaces`);
  }
}

for (const [i, line] of bodyAndFooters.entries()) {
  if ([...line].length > 100) {
    errors.push(`Line ${i + 3} exceeds 100 chars`);
  }
}

if (errors.length > 0) {
  console.error("Commit message policy violations:");
  for (const err of errors) console.error(`  ❌ ${err}`);
  process.exit(1);
}

console.log("✅ Commit message policy passed");
