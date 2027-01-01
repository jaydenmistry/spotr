/** The feed's tabs, in order, shared by the page and its API. Every one but "passed" holds only open cars. */
export const FEED_VIEWS = ["active", "mine", "watching", "passed"] as const;
export type FeedView = (typeof FEED_VIEWS)[number];
