import { EVEN_TRADE_PERCENT, tradeBalance } from '@/lib/draft/display';

export interface TradeBalanceMeterProps {
  /** Trade curve points leaving your team. */
  youSend: number;
  /** Trade curve points coming to your team. */
  youGet: number;
}

export function TradeBalanceMeter({ youSend, youGet }: TradeBalanceMeterProps) {
  const { percent, net, verdict } = tradeBalance(youSend, youGet);
  const points = `${Math.abs(net)} ${Math.abs(net) === 1 ? 'point' : 'points'}`;
  const summary = {
    empty: 'Add picks to compare value',
    even: net === 0 ? 'Even trade' : `Even trade, within ${points}`,
    gain: `You gain ${points}`,
    loss: `You lose ${points}`,
  }[verdict];
  const color = {
    empty: 'text-secondary',
    even: 'text-primary',
    gain: 'text-emerald',
    loss: 'text-red',
  }[verdict];
  const fill = { empty: '', even: 'bg-primary', gain: 'bg-emerald', loss: 'bg-red' }[verdict];
  const width = Math.abs(percent) / 2;

  return (
    <div className="w-full">
      <dl className="flex justify-between gap-4">
        <div>
          <dt className="text-label text-secondary">You send</dt>
          <dd className="font-mono text-xl font-medium tabular-nums">{youSend}</dd>
        </div>
        <div className="text-right">
          <dt className="text-label text-secondary">You get</dt>
          <dd className="font-mono text-xl font-medium tabular-nums">{youGet}</dd>
        </div>
      </dl>
      <div
        role="meter"
        aria-label="Trade balance"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={summary}
        className="relative mt-2 h-4 border-x border-border-strong yard-ticks"
      >
        {/* The band around midfield is the range that counts as even. */}
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-hover"
          style={{ width: `${EVEN_TRADE_PERCENT}%` }}
        />
        <div
          className={`absolute inset-y-1 transition-all ${fill}`}
          style={{ left: `${percent < 0 ? 50 - width : 50}%`, width: `${width}%` }}
        />
        <div className="absolute -inset-y-1 left-1/2 w-px bg-primary" />
      </div>
      <p className={`mt-2 text-center text-label font-semibold ${color}`}>{summary}</p>
    </div>
  );
}
