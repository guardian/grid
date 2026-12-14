import type { Feature } from './types.ts';

export function scenarioCount(features: Feature[]): number {
  let count = 0;
  for (const feature of features) {
    for (const scenario of feature.scenarios) {
      // A Scenario Outline runs once per Examples row, so count each row as a scenario.
      if (scenario.examples.length > 0) {
        for (const example of scenario.examples) count += example.rows.length;
      } else {
        count += 1;
      }
    }
  }
  return count;
}
