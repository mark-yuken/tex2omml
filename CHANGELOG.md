# Changelog

## 0.3.1 (2026-12-21)

- **Corpus: machine learning and statistics.** 40 new equations (linear models and optimization, classification and neural networks, attention, probability and information theory, norms, evaluation and dimensionality reduction) are now converted in the tests; all 204 corpus equations convert without errors. Thanks to [@NginxL](https://github.com/NginxL) ([#13](https://github.com/mark-yuken/tex2omml/pull/13)).
- The release workflow waits up to 10 minutes for a new version to appear on npm before publishing to the MCP Registry.

## 0.3.0 (2026-12-15)

- **CLI: convert several files at once.** `tex2omml a.pptx b.docx` writes one `<name>.math.<ext>` per input and prints a summary for each. A file that cannot be read or written, or has an unsupported extension, is reported and the rest are still converted. Exit status is `2` if any file failed, `1` if only equations failed, `0` otherwise. `-o` still works with a single input. Thanks to [@KeyToCoding](https://github.com/KeyToCoding) ([#14](https://github.com/mark-yuken/tex2omml/pull/14)).
- npm releases are now published from GitHub Actions with [trusted publishing](https://docs.npmjs.com/trusted-publishers) and carry provenance.

## 0.2.1 (2026-12-04)

- Listed on the official MCP Registry (`io.github.mark-yuken/tex2omml`).

## 0.2.0 (2026-12-04)

- MCP server: `npx -y tex2omml mcp`.
- `insertEquation` and `inspectPptx` APIs.

## 0.1.1 (2026-12-04)

- Fix the `bin` path in `package.json`.

## 0.1.0 (2026-12-04)

- First release: LaTeX to native PowerPoint and Word equations (OMML), CLI and library.
