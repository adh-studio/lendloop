export const CATEGORIES = [
  "power tools",
  "hand tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "sports",
  "other",
] as const;

export const CONDITIONS = ["like new", "good", "fair", "worn"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];

export const LIMITS = {
  nameMax: 80,
  descriptionMax: 500,
  messageMax: 300,
} as const;
