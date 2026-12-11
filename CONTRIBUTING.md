# Contributing

Use GitHub Issues to report a problem or propose a template or export change. Include the selected product, its dimensions and units, any structure or add-on settings, and the result you expected.

Run `npm ci` with Node.js 24 to install dependencies. Use `npm run dev` to preview changes and `npm run build` to check the standalone build. Run the tests for the affected geometry or export, for example `npm test -- src/core/drawing.test.ts`.

For a new template or geometry change, document how each dimension is measured, its valid range, and the expected cut, fold, seal and bleed features. Add relevant tests and include a reference example that you are authorized to share. If you checked an approved manufacturing reference or a physical sample, describe what you verified in the pull request.
