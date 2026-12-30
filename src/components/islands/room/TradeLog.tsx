import type { CompletedTrade } from '@/lib/engine/mockDraft';
import { assetLabel, sideValue } from '@/lib/simulator/report';

export function TradeLog({ trades }: { trades: readonly CompletedTrade[] }) {
  return (
    <ul className="border-t border-border">
      {trades.map((trade, index) => (
        <li key={index} className="border-b border-border py-3 text-label">
          <p className="font-semibold">
            {trade.userTeam} with {trade.cpuTeam}
          </p>
          <p className="text-secondary">
            Sent {trade.userSends.map((a) => assetLabel(a, trade.userTeam)).join(', ')} (
            {sideValue(trade.userSends)})
          </p>
          <p className="text-secondary">
            Got {trade.cpuSends.map((a) => assetLabel(a, trade.cpuTeam)).join(', ')} (
            {sideValue(trade.cpuSends)})
          </p>
        </li>
      ))}
    </ul>
  );
}
