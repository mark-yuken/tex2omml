#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { convertLatex, convertOfficeFile } from "./index.js";

const HELP = `tex2omml: LaTeX to native, editable Office equations

Usage:
  tex2omml <file.pptx|file.docx> [...]  Convert equations in one or more Office files
  tex2omml --latex "<tex>" [--inline]   Print the OMML for one equation
  tex2omml mcp                          Run the MCP server (stdio) for AI assistants
  tex2omml --help

Options:
  -o, --output <file>   Single-input output file (default: <name>.math.<ext>)
  --font-size <pt>      Equation font size (default: the size of the replaced text)
  --no-fallback         Do not keep the LaTeX text for apps without Office math

Input files must end in .pptx or .docx (case-insensitive).
Exit status: 0 success, 1 equation failures, 2 file-level failures (highest priority).
`;

async function main(argv: string[]): Promise<number> {
  const args = [...argv];
  const take = (flag: string[]) => {
    const i = args.findIndex((a) => flag.includes(a));
    if (i < 0) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  const flag = (f: string) => {
    const i = args.indexOf(f);
    if (i >= 0) args.splice(i, 1);
    return i >= 0;
  };
  if (!args.length || flag("--help") || flag("-h")) {
    process.stdout.write(HELP);
    return 0;
  }
  const latex = take(["--latex", "-l"]);
  if (latex !== undefined) {
    const res = convertLatex(latex, { displayMode: !flag("--inline") });
    process.stdout.write(res.omml + "\n");
    for (const w of res.warnings) process.stderr.write(`warning: <${w.element}> ${w.message}\n`);
    return 0;
  }
  const outputRequested = args.includes("-o") || args.includes("--output");
  const out = take(["-o", "--output"]);
  if (outputRequested && !out) {
    process.stderr.write("error: --output requires a filename\n");
    return 2;
  }
  const size = take(["--font-size"]);
  const fallback = !flag("--no-fallback");
  if (!args.length) { process.stderr.write(HELP); return 2; }
  if (out !== undefined && args.length !== 1) {
    process.stderr.write("error: --output requires a single input file\n");
    return 2;
  }
  const inputs = new Set(args.map(input => resolve(input)));
  let exitCode = 0;
  for (const input of args) {
    try {
      if (!/\.(pptx|docx)$/i.test(input)) {
        throw new Error("unsupported file extension; expected .pptx or .docx");
      }
      const target = out ?? input.replace(/\.(pptx|docx)$/i, ".math.$1");
      if (args.length > 1 && inputs.has(resolve(target))) {
        throw new Error("output would overwrite an input file");
      }
      const { data, report } = await convertOfficeFile(readFileSync(input), {
        fontSize: size ? Number(size) : undefined, fallback,
      });
      writeFileSync(target, data);
      process.stdout.write(`${report.converted} equation(s) converted -> ${target}\n`);
      for (const f of report.failed) process.stderr.write(`could not convert in ${input} (${f.part}): ${f.latex}\n  ${f.error}\n`);
      if (report.failed.length && exitCode === 0) exitCode = 1;
    } catch (e) {
      process.stderr.write(`error: ${input}: ${e instanceof Error ? e.message : String(e)}\n`);
      exitCode = 2;
    }
  }
  return exitCode;
}

async function runMcp() {
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const { createServer } = await import("./mcp.js");
  await createServer().connect(new StdioServerTransport());
}

if (process.argv[2] === "mcp") {
  runMcp().catch((e: Error) => { process.stderr.write(`error: ${e.message}\n`); process.exit(1); });
} else {
  process.exitCode = await main(process.argv.slice(2));
}
