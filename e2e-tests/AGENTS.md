# Writing e2e tests

Guidance for agents adding or changing end-to-end tests. To run the stack and read reports,
see [README.md](README.md).

The tests use Playwright and [`playwright-bdd`](https://vitalets.github.io/playwright-bdd/),
and run against a full Grid stack. Scenarios are in [`features/`](features) and step
definitions are in [`steps/`](steps). `bddgen` generates Playwright tests from both.

## Layout

```
features/<feature>.feature        Gherkin scenarios
steps/setup.ts                    test, fixtures, TestContext; exports Given/When/Then/Before/After/expect
steps/common.steps.ts             steps shared across features (sign-in, buttons, dialogs)
steps/<feature>/                  one folder per feature
  context.ts                      the feature's TestContext slice (types only)
  *.steps.ts                      step definitions (Given/When/Then/Before/After)
  helpers.ts                      helpers the feature's steps share
steps/utils/                      helpers shared across features (auth, clock, dialogs, routes, api/)
setup/                            stack boot, seeding and global setup (Node side, not steps)
```

Import `Given`, `When`, `Then`, `Before`, `After` and `expect` from
[`steps/setup.ts`](steps/setup.ts), not from `playwright-bdd` or `@playwright/test`.

## Per-scenario state

### Prefer fixtures that own their state

If state exists only to drive one mechanism, such as answering dialogs, holding requests
or cleaning up seeded data, add a fixture to `test` in `setup.ts`. Don't spread that state
across `TestContext` fields. The fixture should:
- keep its state private and expose methods for steps to call, e.g. `dialogs.expect(text)`
  or `heldRequests.release(name)`
- set itself up when it's created, e.g. by installing `page.on('dialog')`
- clean up after `use()`, in a `finally` block where cleanup must also run after a failure

Existing examples:

| Fixture | Purpose |
|---|---|
| `seedImage` | Indexes disposable image copies and deletes them when the scenario ends |
| `dialogs` ([dialogs.ts](steps/utils/dialogs.ts)) | Records and answers dialogs; can hold a confirm open |
| `heldRequests` ([routes.ts](steps/utils/routes.ts)) | Holds named requests until a step releases them |

Steps request only the fixtures they need, e.g. `async ({ page, dialogs }) => …`.
Playwright creates fixtures lazily, so a scenario never builds one it doesn't use.

### Use `testContext` only for values passed between steps

`testContext` holds values one step sets and a later step reads, such as the image a
`Given` seeded and a `When` opens.
- **Shared across features:** only `imageId` and `region`, declared at the top of
  `TestContext` in `setup.ts`. Add a field here only if several features genuinely use it.
- **Feature-specific:** on a property named after the feature folder, in camelCase
  (`leases`, `imageUsages`, `rightsAndRestrictions`). Reads look like
  `testContext.leases.metadataTemplate`.

To add state for a feature:
1. In `steps/<feature>/context.ts`, export an interface such as `LeasesContext`. Keep the file
   types-only: it must not import `setup.ts` or run code at load time.
2. In `setup.ts`, import the type with `import type`, add the key to `TestContext`, and add its
   starting value (usually `{}`) to the `testContext` fixture. A missing starting value is
   a type error, which is intended.
3. Add a doc comment to every field saying what sets it and what reads it.

Don't add `declare module` augmentation or side-effect `import './context.ts'` lines.

## Writing Gherkin

Follow Cucumber's [Writing better Gherkin](https://cucumber.io/docs/bdd/better-gherkin):
- **Describe behaviour, not implementation.** Write `When I add an "Allow use" lease`, not
  the clicks and form fields behind it. Ask: "Would this wording change if the UI were
  rebuilt?" If it would, move the detail into the step definition.
- **Write declaratively.** Each step should express one idea in the user's domain language.
  Leave selectors, URLs and request details to the step code.
- **Given sets up state, When performs one action, Then checks an observable outcome.**
  Phrase `Given` steps as facts that already hold (`Given the image has no leases`,
  `Given I have opened the single image view of the image`).
- **Keep scenarios short and independent.** Test one behaviour per scenario, use
  `Background` only for setup every scenario needs, and use `Scenario Outline` when only
  the data varies.
- **Name a scenario after the behaviour it shows,** e.g. `A user without edit permission
  sees leases read-only`.
- **Give each feature a description** explaining what users can do and why, and point to
  related feature files.
- **Cite evidence.** Follow each scenario with `# Evidence: <source path> lines …` comments
  pointing to the client or server code that produces the behaviour.

### Tags

| Tag | Meaning |
|---|---|
| `@todo` | Specified but not yet implemented; excluded from runs. |
| `@fail` | Implemented but expected to fail until a known bug is fixed (playwright-bdd marks it `test.fail`). Add a comment above explaining the bug. Use this instead of `@todo` when the steps exist. |
| `@fake-clock` | Installs `page.clock` before the page loads. Use `pauseClock` and `page.clock.runFor` from [clock.ts](steps/utils/clock.ts) to run timers instead of waiting for them. |
| `@timing-sensitive` | Depends on real keystroke timing; skipped in coverage runs. |
| `@<feature>` | Feature-wide, used to scope `Before`/`After` hooks. |

## Writing steps

- **Reuse before you add.** Search `steps/` for an existing phrasing before writing a step.
  When two steps have the same body, merge them, e.g. with Cucumber alternatives such as
  `I am alerted/asked {string}`.
- **Specific steps beat clever generic ones.** If a feature needs different behaviour, give
  it its own clearly worded step instead of adding flags to a shared one.
- **Keep shared code where it's used.** Steps shared across features go in
  `common.steps.ts` or `steps/utils/`. Feature-only steps and helpers stay in the feature
  folder: steps in `*.steps.ts` and helpers in `helpers.ts`. When another feature needs a
  helper, import it from that feature's `helpers.ts`, not from a `*.steps.ts` file. If
  several features need it, move it to `steps/utils/`. `setup.ts` should never import
  feature runtime code.
- **Constrain parameters.** For a closed set of values, use `defineParameterType` with
  `oneOf`/`quotedOneOf` from [parameter-types.ts](steps/utils/parameter-types.ts). bddgen
  then reports a typo as an undefined step.
- **Seed through APIs, not the UI.** Use `seedImage` and the `setup/seed-*.ts` helpers to set
  up state quickly and deterministically. Use the UI only for the behaviour under test.
- **Verify persistence at the source of truth.** To prove a write did or didn't happen, read
  the owning service's API (e.g. `storedLeases`). Don't intercept requests and record them
  on context. Note in a comment whether a single read is enough, or whether you need to poll
  because the change goes through thrall or Elasticsearch asynchronously.
- **Navigate to `KAHUNA_APP_URL`** in browser steps so CORS origins match. Use `baseURL` only
  for API-level `request` calls.
- **Switch users with `switchAccount()`/`openUploadPageAs()`.** The `auth` project signs in
  once per run, and authentication is never bypassed.
- **Use doc comments** on exported helpers and on any non-obvious step, explaining *why*.

## Playwright practices

From Playwright's [best practices](https://playwright.dev/docs/best-practices):
- **Test what users see.** Don't assert on implementation details such as function names,
  internal state or CSS classes.
- **Find elements by role and accessible name.** Prefer `getByRole`, `getByLabel` and
  `getByText`, and chain or `filter` to scope them, e.g.
  `page.getByRole('banner').getByRole('link', { name: '…' })`. If an element has no
  accessible name, add one in the app (e.g. `aria-label` or `aria-description`) rather than
  relying on a class.
- **If you must use a CSS class or XPath** (e.g. third-party widgets like Pikaday, or
  org-supplied stylesheets), add a comment explaining why a role-based locator won't work.
  Use `toContainClass` instead of hand-written class regexes.
- **Use web-first assertions,** which retry: `await expect(locator).toBeVisible()`, not
  `expect(await locator.isVisible()).toBe(true)`. Pass a message as the second argument to
  `expect` when the subject isn't obvious, e.g. `expect(stored, 'the stored leases')`.
- **Never wait for a fixed time.** Don't use `waitForTimeout` or `networkidle`. Wait for a
  specific response, URL or element state. Use `@fake-clock` for app timers.
- **Keep scenarios isolated.** Each scenario seeds its own data and must not depend on
  another scenario or on run order, because tests run fully in parallel and are sharded on CI.
- **Control what you don't own.** Use `page.route` (or `heldRequests`) to force failures or
  slow responses, and don't depend on third-party services.
- **Always `await`** Playwright calls and assertions; a floating promise can make a test
  pass without checking anything.
- **Debug with traces.** Use `--trace on`, `npm run test:ui` or `--debug` locally, and the
  first-retry traces in the CI report.

## Checking your work

```bash
npx bddgen                              # every step resolves; reports undefined or ambiguous steps
npx playwright test --list              # all tests load without import errors
npx playwright test --grep "<scenario>" # run the scenarios you changed (needs the stack; see README)
```

Run the scenarios you changed before calling the work done. If the stack isn't available,
say so rather than reporting the tests as passing.
