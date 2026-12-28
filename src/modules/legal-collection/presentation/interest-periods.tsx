import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { formatDate, formatUsd } from "@/shared/presentation/format";
import type { CampaignLabel } from "../application/legal-ports";

export const daysText = (days: number) => `${days} ${days === 1 ? "día" : "días"}`;

type Period = {
  from: string;
  to: string;
  days: number;
  baseUsd: string;
  usdAmount: string;
  campaign?: CampaignLabel;
  /** What was charged, when the figure agreed isn't the computed one. */
  chargedUsd?: string;
};

/** How interest by the day was worked out: each stretch of days with the capital it ran on (D74). */
export function InterestPeriods({ periods }: { periods: readonly Period[] }) {
  if (periods.length === 0) return null;
  const several = new Set(periods.map((period) => period.campaign?.id)).size > 1;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground">Ver cómo se calcula</summary>
      <ul className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
        {periods.map((period, index) => (
          <li key={index} className="flex flex-wrap justify-between gap-x-3">
            <span>
              {several && period.campaign && `${campaignLabel(period.campaign)} · `}
              {formatDate(period.from)} al {formatDate(period.to)} · {daysText(period.days)} sobre{" "}
              {formatUsd(period.baseUsd)}
            </span>
            <span className="tabular-nums">
              {formatUsd(period.usdAmount)}
              {period.chargedUsd !== undefined &&
                period.chargedUsd !== period.usdAmount &&
                ` (cobrado ${formatUsd(period.chargedUsd)})`}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
