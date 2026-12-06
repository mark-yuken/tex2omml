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
