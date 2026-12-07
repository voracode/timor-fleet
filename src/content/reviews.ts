/**
 * Real customer reviews for the home page. Add an entry only with the customer's permission, in their own words.
 * While this list is empty the testimonials block is hidden — the site never shows invented reviews.
 */
export type Review = {
  quote: string;
  /** First name and initial, e.g. "Maria S." */
  name: string;
  /** Optional context, e.g. "Dili → Baucau, 3 days". */
  trip?: string;
};

export const REVIEWS: Review[] = [];
