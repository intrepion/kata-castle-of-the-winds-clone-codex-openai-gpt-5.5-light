# Authored coverage (report only)

Coverage uses the actual Castle Light app entry in a Node VM with explicit document and storage doubles. It covers the full authored runtime (game.ts); generated game.js, browser/metadata verification scripts, tests and assets are not application code. Coverage uses Istanbul on the TypeScript before transpilation, preserving zeros and the full source denominator. Fixture changes enter via save slots, using generated map terrain and real keyboard/click actions.

Run with Node 24.20.0: npm ci --prefix coverage-tools --ignore-scripts --no-audit --no-fund, then npm run --prefix coverage-tools coverage. Report-only, no thresholds and no browser. The unchanged Verify game job independently checks type/build, screenshot metadata, and real browser smoke. This fixture does not replicate rendering, browser APIs or navigation fidelity.
