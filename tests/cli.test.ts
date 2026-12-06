import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it } from "vitest";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const deck = readFileSync(new URL("../examples/regressions.pptx", import.meta.url));
let dir: string;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "tex2omml-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

function run(...args: string[]) {
  return spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), cli, ...args], {
    cwd: dir, encoding: "utf8",
  });
}

async function document(name: string, equation = "$x$") {
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${equation}</w:t></w:r></w:p></w:body></w:document>`);
  writeFileSync(join(dir, name), await zip.generateAsync({ type: "nodebuffer" }));
}

async function fixture(name: string, kind: "valid" | "equation-failure" | "file-failure") {
  if (kind === "file-failure") {
    writeFileSync(join(dir, name), "invalid zip");
    return;
  }
  await document(name, kind === "equation-failure" ? "$\\frac{a$" : "$x$");
}

it.each([
  ["first deck.pptx", "second.pptx"],
  ["first notes.docx", "second.docx"],
  ["first deck.pptx", "second.docx"],
])("converts %s and %s with separate summaries", async (first, second) => {
  for (const name of [first, second]) {
    if (name.endsWith(".pptx")) writeFileSync(join(dir, name), deck);
    else await document(name);
  }
  const result = run(first, second);
  expect(result.status).toBe(0);
  const lines = result.stdout.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  for (const [index, name] of [first, second].entries()) {
    const output = name.replace(/\.(pptx|docx)$/, ".math.$1");
    expect(lines[index]).toContain(output);
    await JSZip.loadAsync(readFileSync(join(dir, output)));
  }
});

it.each(["equation", "invalid", "missing"])("continues after a %s error", async (kind) => {
  if (kind === "equation") await document("bad.docx", "$\\frac{a$");
  if (kind === "invalid") writeFileSync(join(dir, "bad.docx"), "invalid zip");
  await document("good.docx");
  const result = run("bad.docx", "good.docx");
  expect(result.status).toBe(kind === "equation" ? 1 : 2);
  expect(result.stderr).toContain("bad.docx");
  expect(result.stdout).toContain("1 equation(s) converted -> good.math.docx");
  expect(readdirSync(dir)).toContain("good.math.docx");
});

it.each(["equation-first", "file-first"])("gives file-level errors priority (%s)", async (order) => {
  await fixture("equation.docx", "equation-failure");
  await fixture("invalid.docx", "file-failure");
  const inputs = order === "equation-first"
    ? ["equation.docx", "invalid.docx"]
    : ["invalid.docx", "equation.docx"];
  expect(run(...inputs).status).toBe(2);
});

it("continues after both failure types and returns 2 when a later file succeeds", async () => {
  await fixture("invalid.docx", "file-failure");
  await fixture("equation.docx", "equation-failure");
  await fixture("good.docx", "valid");
  const result = run("invalid.docx", "equation.docx", "good.docx");
  expect(result.status).toBe(2);
  expect(result.stdout).toContain("1 equation(s) converted -> good.math.docx");
  expect(readdirSync(dir)).toContain("good.math.docx");
});

it("returns 1 when equation failures are the only failures", async () => {
  await fixture("equation.docx", "equation-failure");
  await fixture("good.docx", "valid");
  const result = run("equation.docx", "good.docx");
  expect(result.status).toBe(1);
  expect(readdirSync(dir)).toContain("good.math.docx");
});

it.each(["-o", "--output"])("rejects %s with two inputs before writing", (option) => {
  writeFileSync(join(dir, "a.pptx"), deck);
  writeFileSync(join(dir, "b.pptx"), deck);
  const result = run("a.pptx", "b.pptx", option, "custom.pptx");
  expect(result.status).toBe(2);
  expect(result.stderr).toMatch(/single|one input/i);
  expect(readdirSync(dir).sort()).toEqual(["a.pptx", "b.pptx"]);
});

it("preserves explicit output for one file", () => {
  writeFileSync(join(dir, "a.pptx"), deck);
  const result = run("a.pptx", "-o", "custom.pptx");
  expect(result.status).toBe(0);
  expect(readdirSync(dir)).toContain("custom.pptx");
});

it("accepts supported extensions case-insensitively", async () => {
  writeFileSync(join(dir, "deck.PPTX"), deck);
  await document("notes.DOCX");
  const result = run("deck.PPTX", "notes.DOCX");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("deck.math.PPTX");
  expect(result.stdout).toContain("notes.math.DOCX");
});

it("rejects unsupported extensions without overwriting and continues", async () => {
  await document("legacy.pptm");
  const original = readFileSync(join(dir, "legacy.pptm"));
  await document("good.docx");
  const result = run("legacy.pptm", "good.docx");
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("legacy.pptm");
  expect(result.stderr).toContain("unsupported file extension");
  expect(result.stdout).toContain("good.math.docx");
  expect(readFileSync(join(dir, "legacy.pptm"))).toEqual(original);
});

it("reports a missing output name without writing", () => {
  writeFileSync(join(dir, "a.pptx"), deck);
  expect(run("a.pptx", "-o").status).toBe(2);
  expect(readdirSync(dir)).toEqual(["a.pptx"]);
});

it("protects later input files from earlier default outputs", () => {
  writeFileSync(join(dir, "a.pptx"), deck);
  writeFileSync(join(dir, "a.math.pptx"), deck);
  const result = run("a.pptx", "a.math.pptx");
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("overwrite an input file");
  expect(readFileSync(join(dir, "a.math.pptx"))).toEqual(deck);
  expect(readdirSync(dir)).toContain("a.math.math.pptx");
});
