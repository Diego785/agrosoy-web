export const REPORTS_PATH = "/reports";

export const reportPath = (slug: string) => `${REPORTS_PATH}/${slug}`;

/** The same filters as the screen, so the file holds what it shows (D62). */
export const reportFilePath = (slug: string, format: "excel" | "pdf", query: string) =>
  `${REPORTS_PATH}/${slug}/${format}${query ? `?${query}` : ""}`;
