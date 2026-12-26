# Local Editing Comparisons

Use this playbook for **operator-approved, disposable-local Grid** comparisons.
It describes how to run and check a specific workflow; it does not grant permission
for writes, resets, service changes, or a new campaign.

| If you are… | Start here |
| --- | --- |
| Running a plain upload timing pair | [Automatic Upload run card](editing-comparisons-upload.md#reuse-the-upload-comparator) |
| Measuring a manual save, arrows or competing work on Upload | [Upload run cards](editing-comparisons-upload.md) |
| Editing Search/Detail metadata, measuring Rights overlap, or checking Library/lifecycle | [Search and other editing run cards](editing-comparisons-workflows.md) |
| Qualifying a recorder in a fixture | [Isolated browser checks](editing-comparisons-workflows.md#reuse-the-isolated-browser-checks) |
| Looking for results instead of running a recorder | [Current comparisons and dashboard](../editing-kupua-kahuna-comparisons.md) · [Gap-closure evidence](../editing-gap-closure-evidence.md) |

## Setup and Scope

Use the [shared preflight](editing-comparisons-setup.md#setup-and-scope) before any run.
It covers local backend and authority checks, [corpus/reset scope](editing-comparisons-setup.md#corpus-and-reset-epochs),
[instrumentation](editing-comparisons-setup.md#instrumentation) and the [evidence contract](editing-comparisons-setup.md#measurement-and-evidence-contract).
The [embedded browser playbook](../embedded-browser-playbook.md) owns browser rules;
see also [network and performance](network-and-performance.md) and [Kahuna operations](kahuna.md).

### Measurement Environment

[Choose and verify the environment](editing-comparisons-setup.md#measurement-environment):
local hosted Kupua versus local Kahuna for parity; Vite for declared diagnostics.
Do not overlap timed arms with other load-producing work.

### Backend Logs and Clock Correlation

[Correlate clocks and retain sanitized aggregates](editing-comparisons-setup.md#backend-logs-and-clock-correlation).

## Recorder Run Cards

| Upload | Search and other workflows |
| --- | --- |
| [Automatic comparator](editing-comparisons-upload.md#reuse-the-upload-comparator) | [Labels and Description](editing-comparisons-workflows.md#reuse-the-label-add-and-removal-recorder) |
| [Hosted first manual save](editing-comparisons-upload.md#hosted-first-manual-save) | [Keywords and Location](editing-comparisons-workflows.md#stage-keywords-and-location-separately) |
| [Description arrows](editing-comparisons-upload.md#upload-description-arrows) | [Library add/remove](editing-comparisons-workflows.md#small-library-add-and-remove) · [Delete/Undelete](editing-comparisons-workflows.md#reuse-the-lifecycle-recorder) |
| [Competing arrows](editing-comparisons-upload.md#competing-upload-arrows) | [Rights tail trace](editing-comparisons-workflows.md#attribute-a-rights-completion-tail) · [Description during Rights](editing-comparisons-workflows.md#description-during-rights-run-card) |

### Reuse the Upload Comparator

[Go to the automatic Upload run card](editing-comparisons-upload.md#reuse-the-upload-comparator).

### Description During Rights Run Card

[Go to the mixed-edit run card](editing-comparisons-workflows.md#description-during-rights-run-card).
