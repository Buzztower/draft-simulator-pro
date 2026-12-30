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
}) {
  const { userTeam, cpuTeam, userSends, cpuSends } = props.offer;
  return (
    <section
      aria-label="Trade offer"
      className="absolute inset-x-2 bottom-2 z-10 max-h-[calc(100%-1rem)] overflow-y-auto border border-amber bg-surface p-4 transition duration-200 @4xl:left-auto @4xl:w-96 starting:translate-y-2 starting:opacity-0"
    >
      <p className="font-semibold">
        The {getTeam(cpuTeam).name} want to trade with {userTeam}
      </p>
      <dl className="mt-3 mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-label">
        <dt className="text-secondary">You send</dt>
        <dd>{userSends.map((asset) => assetLabel(asset, userTeam)).join(', ')}</dd>
        <dt className="text-secondary">You get</dt>
        <dd>{cpuSends.map((asset) => assetLabel(asset, cpuTeam)).join(', ')}</dd>
      </dl>
      <TradeBalanceMeter youSend={sideValue(userSends)} youGet={sideValue(cpuSends)} />
      <div className="mt-4 flex gap-2">
        <Button variant="trade" className="flex-1" onClick={props.onAccept}>
          Accept
        </Button>
        <Button className="flex-1" onClick={props.onDecline}>
          Decline
        </Button>
        <Button variant="quiet" onClick={props.onChange}>
          Change
        </Button>
      </div>
    </section>
  );
}
