# Reproduce the desktop entry point

Use Node 26 and a clean checkout. End users do not need this step. The SDK, React and JSX runtime come from Hermes. No install script runs during Hermes plugin installation.

```sh
npm install --ignore-scripts --no-save --no-package-lock esbuild@0.28.2 lucide-react@0.577.0 fflate@0.8.3
node build.cjs
git diff --exit-code -- desktop/plugin.js
node --test --test-concurrency=1 src/public.test.mjs tests/*.test.mjs
hermes plugins validate .
```

To exercise the checked-in renderer with local Chrome, add the versions of React, React DOM and Playwright Core listed in `.github/workflows/windows.yml` to the same npm install command. Run `node tests/desktop.cjs` and `node tests/dealership.cjs` separately. The fixtures use synthetic customers and intercept requests.

If testing changes, use an isolated Hermes home. Never use a live account as a test fixture.

## Optional Apple Calendar helper

For macOS 14+ with Xcode developer tools. Review the source and build locally from the installed `dashboard` directory. This creates a local ad hoc signed helper. No prebuilt executable is included. A local signature is not Apple notarization. Rebuild if needed after updates. The self-test does not request calendar access. Only approve EventKit access when you choose to connect.

```sh
swiftc -parse-as-library -O -framework EventKit -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker DeskCalendar.plist DeskCalendar.swift -o DeskCalendar && codesign --force --sign - DeskCalendar && chmod 700 DeskCalendar && codesign --verify DeskCalendar && printf '{"op":"selftest"}' | ./DeskCalendar
```
