# Windglass Keep extended coverage

With Node.js 24.20.0, run from the checkout root:

```sh
npm ci --prefix coverage-tools --ignore-scripts --no-audit --no-fund
node .github/windglass-coverage/report.cjs
```

The report uses lockfile-pinned tools and measures the entire authored `game.ts`. This compatibility entrypoint runs the same suite as the hosted report, including the final charter, shop limits, mana limits, and Hexer defeat/recovery via the public save-slot UI. The DOM, storage and deferred callbacks are test doubles, not a browser simulation. The compatibility entrypoint and hosted report use the same fixtures without changing the scope or the published game.
