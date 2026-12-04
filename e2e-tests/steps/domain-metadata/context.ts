import type { DomainMetadataSpecConfig } from '../utils/test-config.ts';

export interface DomainMetadataContext {
  /**
   * The model a `Given` gave Kahuna, set by configureDomainMetadataModel. Read by the steps
   * that name its fields, to find what each field is stored as.
   */
  model?: DomainMetadataSpecConfig;
  /** Set when a scenario deliberately makes metadata saves fail. */
  savingFails?: boolean;
}
