import { Button } from '@/components/ui/Button';
import { TradeBalanceMeter } from '@/components/ui/TradeBalanceMeter';
import { getTeam } from '@/lib/draft/teams';
import type { TradeProposal } from '@/lib/engine/mockDraft';
import { assetLabel, sideValue } from '@/lib/simulator/report';

export function OfferCard(props: {
  offer: TradeProposal;
  onAccept: () => void;
  onDecline: () => void;
  onChange: () => void;
  /** In a draft room, who is offering. */
  from?: string;
  busy?: boolean;
}) {
  const { userTeam, cpuTeam, userSends, cpuSends } = props.offer;
  return (
    <section
      aria-label="Trade offer"
      className="absolute inset-x-2 bottom-2 z-10 max-h-[calc(100%-1rem)] overflow-y-auto border border-amber bg-surface transition duration-200 @4xl:left-auto @4xl:w-96 starting:translate-y-2 starting:opacity-0"
    >
      <h2 className="bg-amber px-4 py-2.5 font-display text-2xl leading-tight font-bold text-canvas">
        {props.from
          ? `${props.from} (${cpuTeam}) wants to trade with ${userTeam}`
          : `The ${getTeam(cpuTeam).name} want to trade with ${userTeam}`}
      </h2>
      <div className="p-4">
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-label">
          <dt className="text-secondary">You send</dt>
          <dd>{userSends.map((asset) => assetLabel(asset, userTeam)).join(', ')}</dd>
          <dt className="text-secondary">You get</dt>
          <dd>{cpuSends.map((asset) => assetLabel(asset, cpuTeam)).join(', ')}</dd>
        </dl>
        <TradeBalanceMeter youSend={sideValue(userSends)} youGet={sideValue(cpuSends)} />
        <div className="mt-4 flex gap-2">
          <Button variant="trade" className="flex-1" disabled={props.busy} onClick={props.onAccept}>
            Accept
          </Button>
          <Button className="flex-1" disabled={props.busy} onClick={props.onDecline}>
            Decline
          </Button>
          <Button variant="quiet" onClick={props.onChange}>
            Change
          </Button>
        </div>
      </div>
    </section>
  );
}
