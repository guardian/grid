export interface AdditionalMetadataContext {
  /** The images "the image" was derived from, in order. Set by a `Given`; read by search steps. */
  derivedFrom?: string[];
  /** The image "the image" replaces. Set by a `Given`; read by the steps that go to it. */
  replaces?: string;
  /** The id a step searched for, for a `Then` to check the search results are for it. */
  searchedId?: string;
  /** The heading of the field a `Then` last checked, for "it" in a later `Then`. */
  lastField?: string;
}
