export interface ImageTitleAndDescriptionContext {
  /**
   * Ids of the images a seeding `Given` indexed, in order. The first is also `imageId`. Read by
   * the steps that select the images or check what was stored for them.
   */
  imageIds?: string[];
}
