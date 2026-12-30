import { describe, expect, it } from 'vitest';
import {
  assetValue,
  counterOffer,
  evaluateTrade,
  incomingOffer,
  MAX_OFFER_ASK,
  MAX_OVERPAY,
  urgency,
} from './cpuTrade';
import {
  applyTrade,
  createDraft,
  currentSlot,
  isUserTeam,
  makePick,
  type Chaos,
  type DraftAsset,
  type TradeProposal,
} from './mockDraft';
import { chooseCpuPick } from './cpuDraft';
import { future, pick, playTo, testConfig } from './testDraft';

const config = testConfig({ userTeams: ['BUF'] }, 7);
const start = createDraft(config);
const owned = (team: string) => config.slots.filter((s) => s.team === team).map((s) => s.overall);
const mine = owned('BUF');
const first = config.slots[0]!.team;
const raw = (assets: readonly DraftAsset[]) => assets.reduce((sum, a) => sum + assetValue(a), 0);
const propose = (
  userSends: DraftAsset[],
  cpuSends: DraftAsset[],
  cpuTeam = first,
): TradeProposal => ({ userTeam: 'BUF', cpuTeam, userSends, cpuSends });

describe('evaluateTrade', () => {
  it('turns down a one-sided trade', () => {
    expect(evaluateTrade(config, start, propose([], [pick(1)])).reaction).toBe('refuses');
    expect(evaluateTrade(config, start, propose([pick(mine[0]!)], [])).reaction).toBe('refuses');
  });

  it('turns down more picks than a trade can hold', () => {
    const { reason } = evaluateTrade(config, start, propose(mine.map(pick), [pick(1)]));
    expect(reason).toBe('Each team can send 6 picks at most.');
  });

  it('will not sell the first pick for a pile of late ones, whatever the raw total', () => {
    const pile = [...mine.slice(2, 6).map(pick), future(1, 3, 'BUF'), future(2, 2, 'BUF')];
    const verdict = evaluateTrade(config, start, propose(pile, [pick(1)]));
    expect(verdict).toEqual({ reaction: 'refuses', reason: `${first} wants a better pick back.` });
  });

  it('answers yes, close or no as the price rises', () => {
    const steps = [
      [pick(mine[0]!)],
      [pick(mine[0]!), pick(mine[1]!), future(1, 1, 'BUF'), future(2, 1, 'BUF')],
      [
        ...mine.slice(0, 3).map(pick),
        future(1, 1, 'BUF'),
        future(2, 1, 'BUF'),
        future(1, 2, 'BUF'),
      ],
    ];
    const reactions = steps.map(
      (sends) => evaluateTrade(config, start, propose(sends, [pick(1)])).reaction,
    );
    expect(reactions).toEqual(['refuses', 'close', 'accepts']);
  });

  it('values a future pick below the same pick this year', () => {
    expect(assetValue(future(1, 2, 'BUF'))).toBeLessThan(assetValue(pick(48)));
  });
});

describe('urgency', () => {
  const only = (position: 'QB' | 'S') => {
    const prospects = config.prospects.filter((p) => p.position === position);
    return testConfig({ prospects, needs: { KC: { QB: 5, S: 5 }, SF: { QB: 1, S: 1 } } });
  };
  const at = (c: ReturnType<typeof only>, team: 'KC' | 'SF') =>
    urgency(c, createDraft(c), team, 60);

  it('is highest for a quarterback and zero without a need', () => {
    expect(at(only('QB'), 'KC')).toBeGreaterThan(at(only('S'), 'KC'));
    expect(at(only('S'), 'KC')).toBeGreaterThan(0);
    expect(at(only('QB'), 'SF')).toBe(0);
  });
});

describe('counterOffer', () => {
  it('adds the least that gets a yes', () => {
    const target = config.slots.find((s) => s.overall === mine[0]! - 6)!;
    const proposal = propose([pick(mine[0]!)], [pick(target.overall)], target.team);
    const counter = counterOffer(config, start, proposal)!;
    expect(evaluateTrade(config, start, proposal).reaction).not.toBe('accepts');
    expect(evaluateTrade(config, start, counter).reaction).toBe('accepts');
    expect(raw(counter.userSends)).toBeLessThan(raw(counter.cpuSends) * 1.15);
  });

  it('gives up when two more picks are not enough or do not fit', () => {
    const cheap = propose([future(2, 4, 'BUF')], [pick(1), pick(2)].slice(0, 1));
    expect(counterOffer(config, start, cheap)).toBeNull();
    const full = propose(mine.slice(1, 7).map(pick), [pick(1)]);
    expect(counterOffer(config, start, full)).toBeNull();
  });
});

describe('incoming offers', () => {
  const collect = (chaos: Chaos) => {
    const offers = { up: 0, down: 0 };
    for (let seed = 1; seed <= 8; seed++) {
      const draft = testConfig({ seed, chaos, userTeams: ['DET', 'NYJ'] }, 7);
      let state = createDraft(draft);
      for (let slot = currentSlot(state); slot; slot = currentSlot(state)) {
        const offer = incomingOffer(draft, state);
        if (offer) {
          const sent = raw(offer.userSends);
          const got = raw(offer.cpuSends);
          // Always a trade that team would accept, legal, and inside the curve's bounds.
          expect(evaluateTrade(draft, state, offer).reaction).toBe('accepts');
          expect(() => applyTrade(draft, state, offer)).not.toThrow();
          expect(incomingOffer(draft, state)).toEqual(offer);
          if (isUserTeam(draft, slot.team)) {
            offers.up++;
            expect(got).toBeGreaterThanOrEqual(sent);
            expect(got).toBeLessThanOrEqual(sent * MAX_OVERPAY);
          } else {
            offers.down++;
            expect(sent).toBeLessThanOrEqual(got * MAX_OFFER_ASK);
          }
        }
        state = makePick(draft, state, chooseCpuPick(draft, state));
      }
    }
    return offers;
  };

  it('stays fair and gets busier with chaos', () => {
    const calm = collect('realistic');
    const wild = collect('wild');
    expect(calm.up).toBeGreaterThan(0);
    expect(calm.down).toBeGreaterThan(0);
    expect(wild.up).toBeGreaterThan(calm.up);
  });

  it('is nothing once the draft or your picks are over', () => {
    const short = testConfig({ userTeams: ['MIA'] }, 1);
    const after = playTo(short, 20);
    expect(incomingOffer(short, after)).toBeNull();
    expect(incomingOffer(short, playTo(short))).toBeNull();
  });
});

describe('the bound on every accepted trade', () => {
  it('never lets the CPU send more than the cap over what it gets', () => {
    const state = playTo(config, 20);
    const theirs = state.slots.slice(20, 60).filter((slot) => slot.team !== 'BUF');
    let accepted = 0;
    for (const slot of theirs) {
      for (const sends of [mine.slice(0, 1), mine.slice(0, 2), mine.slice(1, 3)]) {
        const extras = owned(slot.team).filter((overall) => overall > slot.overall);
        for (let n = 0; n <= extras.length; n++) {
          const gets = [slot.overall, ...extras.slice(0, n)].map(pick);
          const offer = propose(sends.map(pick), gets, slot.team);
          if (evaluateTrade(config, state, offer).reaction !== 'accepts') continue;
          accepted++;
          expect(raw(gets)).toBeLessThanOrEqual(raw(offer.userSends) * MAX_OVERPAY);
        }
      }
    }
    expect(accepted).toBeGreaterThan(0);
  });
});
