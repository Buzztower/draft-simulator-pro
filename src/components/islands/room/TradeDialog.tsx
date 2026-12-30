import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Select } from '@/components/ui/Field';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { TradeBalanceMeter } from '@/components/ui/TradeBalanceMeter';
import { getTeam, TEAMS, type TeamCode } from '@/lib/draft/teams';
import { counterOffer, evaluateTrade } from '@/lib/engine/cpuTrade';
import {
  assetKey,
  remainingSlots,
  teamAssets,
  type DraftAsset,
  type DraftConfig,
  type DraftState,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { assetLabel, sideValue } from '@/lib/simulator/report';

const LIKELIHOOD = {
  accepts: { label: 'Likely to accept', tone: 'text-emerald', bars: 3 },
  close: { label: 'Close, but not there', tone: 'text-amber', bars: 2 },
  refuses: { label: 'Unlikely to accept', tone: 'text-red', bars: 1 },
};

function AssetList(props: {
  title: string;
  team: TeamCode;
  assets: DraftAsset[];
  chosen: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 flex w-full items-center justify-between gap-2 font-display text-2xl leading-none font-semibold">
        {props.title}
        <TeamBadge code={props.team} />
      </legend>
      <div className="max-h-56 overflow-y-auto border border-border sm:max-h-72">
        {props.assets.map((asset) => {
          const key = assetKey(asset);
          return (
            <label
              key={key}
              className="flex min-h-11 cursor-pointer items-center gap-2 border-b border-border px-2 text-label transition-colors last:border-b-0 hover:bg-hover has-checked:bg-elevated sm:gap-3 sm:px-3"
            >
              <input
                type="checkbox"
                checked={props.chosen.has(key)}
                onChange={() => props.onToggle(key)}
                className="size-4 shrink-0 accent-cyan"
              />
              <span className="min-w-0 flex-1 font-medium">{assetLabel(asset, props.team)}</span>
              <span className="font-mono text-data text-secondary tabular-nums">
                {sideValue([asset])}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface TradeDialogProps {
  config: DraftConfig;
  state: DraftState;
  /** Where to start: an offer to change, or just the teams. */
  initial: TradeProposal;
  onClose: () => void;
  /** A rejected promise's message is shown as the answer. */
  onTrade: (proposal: TradeProposal) => void | Promise<void>;
  /** In a draft room: the names of the other people, by the teams they run. They answer for themselves. */
  people?: ReadonlyMap<TeamCode, string>;
}

export default function TradeDialog({
  config,
  state,
  initial,
  onClose,
  onTrade,
  people,
}: TradeDialogProps) {
  const [userTeam, setUserTeam] = useState(initial.userTeam);
  const [cpuTeam, setCpuTeam] = useState(initial.cpuTeam);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set([...initial.userSends, ...initial.cpuSends].map(assetKey)),
  );
  /** The CPU team's answer to the trade as it stands. Cleared by any change. */
  const [answer, setAnswer] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const person = people?.get(cpuTeam);

  const mine = teamAssets(state, userTeam);
  const theirs = teamAssets(state, cpuTeam);
  const pick = (assets: DraftAsset[]) => assets.filter((asset) => chosen.has(assetKey(asset)));
  const proposal: TradeProposal = {
    userTeam,
    cpuTeam,
    userSends: pick(mine),
    cpuSends: pick(theirs),
  };
  const ready = proposal.userSends.length > 0 && proposal.cpuSends.length > 0;
  const verdict = evaluateTrade(config, state, proposal);
  const likelihood = LIKELIHOOD[verdict.reaction];

  const change = (next: ReadonlySet<string>) => {
    setChosen(next);
    setAnswer(null);
  };
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (!next.delete(key)) next.add(key);
    change(next);
  };
  const askForCounter = () => {
    const counter = counterOffer(config, state, proposal);
    if (counter) {
      change(new Set([...counter.userSends, ...counter.cpuSends].map(assetKey)));
      const added = counter.userSends
        .filter((asset) => !chosen.has(assetKey(asset)))
        .map((asset) => assetLabel(asset, userTeam));
      setAnswer(`${cpuTeam} would do it if you add ${added.join(' and ')}.`);
    } else {
      setAnswer(`${cpuTeam} cannot find a version of this that works. Ask for less.`);
    }
  };

  const send = async () => {
    if (!person && verdict.reaction !== 'accepts') return setAnswer(verdict.reason);
    setSending(true);
    try {
      await onTrade(proposal);
    } catch (error) {
      setAnswer((error as Error).message);
      setSending(false);
    }
  };

  const onBoard = remainingSlots(state);
  const partners = TEAMS.filter((team) => !config.userTeams.includes(team.code));

  return (
    <Dialog
      title="Propose a trade"
      onClose={onClose}
      footer={
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <p aria-live="polite" className="min-h-5 text-label">
            {answer ??
              (ready && person ? (
                `${person} runs ${cpuTeam} and will decide.`
              ) : ready ? (
                <span className="flex items-center gap-2.5">
                  <span aria-hidden="true" className={`flex gap-0.5 ${likelihood.tone}`}>
                    {[1, 2, 3].map((n) => (
                      <span
                        key={n}
                        className={`h-3 w-2 ${n <= likelihood.bars ? 'bg-current' : 'bg-border-strong'}`}
                      />
                    ))}
                  </span>
                  {likelihood.label}
                </span>
              ) : (
                <span className="text-secondary">Choose picks from both teams.</span>
              ))}
          </p>
          <div className="flex gap-2">
            {!person && (
              <Button
                className="flex-1"
                disabled={!ready || verdict.reaction === 'accepts'}
                onClick={askForCounter}
              >
                Ask for a counter
              </Button>
            )}
            <Button
              variant="primary"
              className="flex-1"
              disabled={!ready || sending}
              onClick={() => void send()}
            >
              Send offer
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {config.userTeams.length > 1 ? (
            <Field label="Your team">
              <Select
                value={userTeam}
                onChange={(event) => {
                  setUserTeam(event.target.value as TeamCode);
                  change(new Set());
                }}
              >
                {config.userTeams.map((code) => (
                  <option key={code} value={code}>
                    {getTeam(code).city} {getTeam(code).name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <div>
              <p className="mb-1.5 text-label font-medium text-secondary">Your team</p>
              <p className="flex min-h-11 items-center font-semibold">
                {getTeam(userTeam).city} {getTeam(userTeam).name}
              </p>
            </div>
          )}
          <Field label="Trade with">
            <Select
              value={cpuTeam}
              onChange={(event) => {
                setCpuTeam(event.target.value as TeamCode);
                change(new Set(proposal.userSends.map(assetKey)));
              }}
            >
              {partners.map(({ code, name }) => {
                const next = onBoard.find((slot) => slot.team === code);
                return (
                  <option key={code} value={code}>
                    {name}
                    {people?.has(code) ? ` (${people.get(code)})` : ''}
                    {next ? `, pick ${next.overall}` : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          <AssetList
            title="You send"
            team={userTeam}
            assets={mine}
            chosen={chosen}
            onToggle={toggle}
          />
          <AssetList
            title="You get"
            team={cpuTeam}
            assets={theirs}
            chosen={chosen}
            onToggle={toggle}
          />
        </div>
        <TradeBalanceMeter
          youSend={sideValue(proposal.userSends)}
          youGet={sideValue(proposal.cpuSends)}
        />
      </div>
    </Dialog>
  );
}
