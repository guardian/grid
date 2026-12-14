import type { APIResponse } from '@playwright/test';

export interface HealthcheckContext {
  response?: APIResponse;
}
