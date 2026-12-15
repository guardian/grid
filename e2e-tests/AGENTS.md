# Writing e2e tests

Guidance for agents adding or changing end-to-end tests. To run the stack and read reports,
see [README.md](README.md).

The tests use Playwright and [`playwright-bdd`](https://vitalets.github.io/playwright-bdd/),
and run against a full Grid stack. Scenarios are in [`features/`](features) and step
definitions are in [`steps/`](steps). `bddgen` generates Playwright tests from both.

Use the best practice guidance in the `feature-file-step-definitions` skill when creating or making changes to tests.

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
| `seedImage` | Indexes disposable image copies and deletes them when the scenario ends. A `metadata` override merges into the copy's metadata; a field set to `undefined` is removed |
| `createdCollections` | Records collections a scenario creates through Kahuna, and removes them from the collections tree when the scenario ends |
| `dialogs` ([dialogs.ts](steps/utils/dialogs.ts)) | Records and answers dialogs; can hold a confirm open |
| `heldRequests` ([routes.ts](steps/utils/routes.ts)) | Holds named requests until a step releases them |
| `labelSaves` ([label-saves.ts](steps/utils/label-saves.ts)) | Records label changes, to wait for one to be answered, or check none was made |
| `metadataSaves` ([metadata-saves.ts](steps/utils/metadata-saves.ts)) | Records metadata saves, to check one was made, or none; `failAll()` makes them fail |
| `photoshootSaves` ([photoshoot-saves.ts](steps/utils/photoshoot-saves.ts)) | Records photoshoot changes, so a check that an image has none waits for the change to be answered |
| `contentApi` ([content-api.ts](steps/utils/content-api.ts)) | Answers media-api's `capiUsages` endpoint with the web articles steps choose; in DEV media-api reports none |
| `usageService` ([usage-service.ts](steps/utils/usage-service.ts)) | Stands in for the usage service, which isn't in the stack: serves an image copy's stored usages and deletes them as thrall would |

Steps request only the fixtures they need, e.g. `async ({ page, dialogs }) => …`.
Playwright creates fixtures lazily, so a scenario never builds one it doesn't use.

### Use `testContext` only for values passed between steps

`testContext` holds values one step sets and a later step reads, such as the image a
`Given` seeded and a `When` opens.
- **Shared across features:** only `imageId`, `selectedImages`, `region` and `uploadedImageIds`, declared at the
  top of `TestContext` in `setup.ts`. Add a field here only if several features genuinely use it.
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

## Checking your work

```bash
npx bddgen                              # every step resolves; reports undefined or ambiguous steps
npx playwright test --list              # all tests load without import errors
npx playwright test --grep "<scenario>" # run the scenarios you changed (needs the stack; see README)
```

Run the scenarios you changed before calling the work done. If the stack isn't available,
say so rather than reporting the tests as passing.
