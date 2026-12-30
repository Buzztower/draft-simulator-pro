/** Share cards, 1200 by 630. Drawn by Satori, so every box is flex and every style inline. */
import type { CSSProperties, ReactNode } from 'react';
import {
  gradeTone,
  positionUnit,
  type Grade,
  type Position,
  type PositionGroup,
} from '@/lib/draft/display';
import { getTeam, TEAMS, type TeamCode } from '@/lib/draft/teams';
import { percent, points, type GmReport } from '@/lib/gm/report';
import { whereabouts, type RoomResult } from '@/lib/rooms/scores';
import { signed, type MockCardModel } from '@/lib/share';
import { DISCLAIMER, SITE_DOMAIN } from '@/lib/site';
import { CARD, color, display, mono, sans } from './theme';

const oneLine: CSSProperties = {
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

function Logo({ size }: { size: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.4 }}>
      <svg width={size} height={size} viewBox="0 0 24 24">
        <path fill={color.emerald} d="M5 0h19v19l-5 5H0V5z" />
        <path
          fill="none"
          stroke={color.canvas}
          strokeWidth="3"
          d="M8 6.5h4a5.5 5.5 0 0 1 0 11H8z"
        />
      </svg>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: size }}>{SITE_DOMAIN}</div>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        ...CARD,
        display: 'flex',
        flexDirection: 'column',
        background: color.canvas,
        color: color.primary,
        fontFamily: sans,
      }}
    >
      {children}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 70,
          padding: '0 48px',
          borderTop: `1px solid ${color.border}`,
        }}
      >
        <Logo size={30} />
        <div style={{ fontSize: 15, color: color.secondary }}>{DISCLAIMER}</div>
      </div>
    </div>
  );
}

function GradeStamp({ grade }: { grade: Grade }) {
  const tone = color[gradeTone(grade) as 'emerald' | 'cyan' | 'amber' | 'red'];
  return (
    <div
      style={{
        display: 'flex',
        position: 'relative',
        width: 164,
        height: 164,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg width="164" height="164" viewBox="0 0 100 100" style={{ position: 'absolute' }}>
        <path d="M22 2H98V78L78 98H2V22z" fill={color.canvas} stroke={tone} strokeWidth="3.5" />
      </svg>
      <div
        style={{
          // Positioned, or the stamp would paint over it.
          position: 'relative',
          fontFamily: display,
          fontWeight: 700,
          fontSize: 104,
          lineHeight: 1,
          color: tone,
        }}
      >
        {grade.replace('-', '\u2212')}
      </div>
    </div>
  );
}

function PositionBlock({ position }: { position: Position | PositionGroup }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 76,
        height: 38,
        borderRadius: 3,
        background: color[positionUnit(position)],
        color: color.canvas,
        fontFamily: mono,
        fontSize: 22,
      }}
    >
      {position}
    </div>
  );
}

function TeamTag({ code }: { code: TeamCode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 72,
        height: 38,
        background: color.elevated,
        borderLeft: `4px solid ${getTeam(code).accent}`,
        fontFamily: mono,
        fontSize: 22,
      }}
    >
      {code}
    </div>
  );
}

function PickRow(props: {
  pick: MockCardModel['picks'][number];
  height: number;
  showTeam: boolean;
  /** Larger type for a card with only a few picks. */
  large: boolean;
}) {
  const { pick, height, showTeam, large } = props;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        height,
        borderBottom: `1px solid ${color.border}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          width: large ? 104 : 76,
          fontFamily: display,
          fontWeight: 700,
          fontSize: large ? 72 : 48,
          lineHeight: 1,
        }}
      >
        {pick.overall}
      </div>
      <div
        style={{
          display: 'flex',
          flex: 1,
          flexDirection: large ? 'column' : 'row',
          alignItems: large ? 'stretch' : 'baseline',
          gap: large ? 0 : 16,
          minWidth: 0,
        }}
      >
        <div
          style={{
            ...oneLine,
            flexShrink: 0,
            maxWidth: showTeam ? (large ? 340 : 270) : large ? 430 : 360,
            fontFamily: display,
            fontWeight: 700,
            fontSize: large ? 50 : 38,
            lineHeight: 1.2,
          }}
        >
          {pick.name}
        </div>
        <div
          style={{
            ...oneLine,
            ...(large ? {} : { flex: 1 }),
            fontSize: large ? 26 : 22,
            color: color.secondary,
          }}
        >
          {pick.school}
        </div>
      </div>
      {showTeam && <TeamTag code={pick.team} />}
      <PositionBlock position={pick.position} />
    </div>
  );
}

const ROWS_HEIGHT = 500;

export function MockCard({ card }: { card: MockCardModel }) {
  const { code, teams, name, title, overall, picks, more, net } = card;
  const large = picks.length <= 3;
  const rowHeight = Math.min(
    large ? 150 : 96,
    Math.floor((ROWS_HEIGHT - (more > 0 ? 36 : 0)) / picks.length),
  );
  const netColor = net === null || net === 0 ? color.primary : net > 0 ? color.emerald : color.red;
  return (
    <Frame>
      <div style={{ display: 'flex', flex: 1 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: 388,
            padding: '36px 28px 34px 40px',
            background: color.surface,
            borderLeft: `8px solid ${code ? getTeam(code).accent : color['border-strong']}`,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 26, color: color.secondary }}>{title}</div>
            <div
              style={{
                fontFamily: display,
                fontWeight: 700,
                fontSize: code ? 132 : 76,
                lineHeight: 1,
                marginTop: 6,
              }}
            >
              {code ?? name}
            </div>
            {!code && teams.length <= 8 && (
              <div style={{ marginTop: 14, fontFamily: mono, fontSize: 24, lineHeight: 1.4 }}>
                {teams.join('  ')}
              </div>
            )}
            {code && (
              <div
                style={{
                  ...oneLine,
                  fontFamily: display,
                  fontWeight: 700,
                  fontSize: 36,
                  lineHeight: 1.2,
                }}
              >
                {name}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            {overall && <GradeStamp grade={overall.letter} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {overall && (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ fontFamily: mono, fontSize: 34, lineHeight: 1.1 }}>
                    {overall.score.toFixed(1)}
                  </div>
                  <div style={{ fontSize: 20, color: color.secondary }}>out of 100</div>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ fontFamily: mono, fontSize: 34, lineHeight: 1.1, color: netColor }}>
                  {net === null ? '0' : signed(net)}
                </div>
                <div style={{ fontSize: 20, color: color.secondary }}>
                  {net === null ? 'no trades' : 'trade value'}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            padding: '0 48px 0 28px',
          }}
        >
          {picks.map((pick) => (
            <PickRow
              key={pick.overall}
              pick={pick}
              height={rowHeight}
              showTeam={!code}
              large={large}
            />
          ))}
          {more > 0 && (
            <div style={{ marginTop: 10, marginLeft: 96, fontSize: 20, color: color.secondary }}>
              {`and ${more} more ${more === 1 ? 'pick' : 'picks'}`}
            </div>
          )}
          {picks.length === 0 && (
            <div style={{ fontFamily: display, fontWeight: 700, fontSize: 52 }}>
              Traded away every pick
            </div>
          )}
        </div>
      </div>
    </Frame>
  );
}

const CARD_PLACES = 6;

/**
 * Text people typed. The card's fonts cover Latin letters only, so anything else is left out
 * rather than drawn as empty boxes.
 */
export const drawable = (text: string, instead: string) =>
  text
    .normalize('NFC')
    .replace(/[^\u0020-\u007e\u00a0-\u017f\u2018-\u201d]/g, '')
    .replace(/\s+/g, ' ')
    .trim() || instead;

/** How a room did against the real draft. */
export function RoomCard({
  name,
  result,
  entered,
}: {
  name: string;
  result: RoomResult<{ name: string }>;
  entered: number;
}) {
  const { standings, crystalBall, through } = result;
  const shown = standings.slice(0, CARD_PLACES);
  const more = standings.length - shown.length;
  const rowHeight = Math.min(112, Math.floor((ROWS_HEIGHT - (more > 0 ? 36 : 0)) / shown.length));
  const size = Math.min(56, rowHeight * 0.6);
  return (
    <Frame>
      <div style={{ display: 'flex', flex: 1 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: 440,
            padding: '36px 28px 34px 40px',
            background: color.surface,
            borderLeft: `8px solid ${color.emerald}`,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 26, color: color.secondary }}>
              {`Room results, ${entered} real ${entered === 1 ? 'pick' : 'picks'} in`}
            </div>
            <div
              style={{
                display: 'block',
                lineClamp: 3,
                marginTop: 8,
                fontFamily: display,
                fontWeight: 700,
                fontSize: name.length > 22 ? 56 : 76,
                lineHeight: 1,
                wordBreak: 'break-word',
              }}
            >
              {drawable(name, 'Draft room')}
            </div>
          </div>
          {crystalBall && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 24, color: color.emerald }}>Crystal Ball</div>
              <div
                style={{
                  ...oneLine,
                  fontFamily: display,
                  fontWeight: 700,
                  fontSize: 46,
                  lineHeight: 1.2,
                }}
              >
                {drawable(crystalBall.by.name, 'A friend')}
              </div>
              <div style={{ ...oneLine, fontSize: 22 }}>
                {`${crystalBall.outcome.pick.name} to ${crystalBall.outcome.pick.team} at ${crystalBall.outcome.pick.overall}`}
              </div>
              <div style={{ ...oneLine, fontSize: 22, color: color.secondary }}>
                {whereabouts(crystalBall.outcome, through)}
              </div>
            </div>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            padding: '0 48px 0 28px',
          }}
        >
          {shown.map(({ place, entry, total }, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 24,
                height: rowHeight,
                borderBottom: `1px solid ${color.border}`,
                fontFamily: display,
                fontWeight: 700,
                fontSize: size,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  width: 64,
                  color: place === 1 ? color.emerald : color.secondary,
                }}
              >
                {place}
              </div>
              <div style={{ ...oneLine, flex: 1 }}>{drawable(entry.name, 'A friend')}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                {total}
                <div
                  style={{
                    fontFamily: sans,
                    fontWeight: 500,
                    fontSize: 20,
                    color: color.secondary,
                  }}
                >
                  pts
                </div>
              </div>
            </div>
          ))}
          {more > 0 && (
            <div style={{ marginTop: 10, marginLeft: 88, fontSize: 20, color: color.secondary }}>
              {`and ${more} more`}
            </div>
          )}
        </div>
      </div>
    </Frame>
  );
}

/** For every page that has no card of its own. */
export function SiteCard({ year }: { year: number }) {
  return (
    <Frame>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '44px 48px 0' }}>
        <div style={{ fontFamily: display, fontWeight: 700, fontSize: 112, lineHeight: 0.95 }}>
          {`${year} NFL mock draft simulator`}
        </div>
        <div style={{ marginTop: 14, fontSize: 28, color: color.secondary }}>
          Pick for your team, trade with the other 31, and get a grade.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 34 }}>
          {TEAMS.map((team) => (
            <div
              key={team.code}
              style={{
                display: 'flex',
                alignItems: 'center',
                width: 132.75,
                boxSizing: 'border-box',
                height: 44,
                paddingLeft: 14,
                background: color.surface,
                borderLeft: `4px solid ${team.accent}`,
                fontFamily: display,
                fontWeight: 700,
                fontSize: 30,
              }}
            >
              {team.code}
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

/** One GM's draft record. */
export function GmCard({ gm }: { gm: GmReport }) {
  const record = gm.settled ?? gm.all;
  const teams = [...new Set(gm.tenures.map((tenure) => tenure.team))];
  const facts = [
    ['Value per pick', points(record.perPick)],
    ['Hit rate', percent(record.hitRate)],
    ['Picks', String(record.picks)],
  ];
  return (
    <Frame>
      <div style={{ display: 'flex', flex: 1 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: 480,
            padding: '36px 28px 34px 40px',
            background: color.surface,
            borderLeft: `8px solid ${getTeam(teams[0]!).accent}`,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 26, color: color.secondary }}>NFL GM draft grade</div>
            <div
              style={{
                fontFamily: display,
                fontWeight: 700,
                fontSize: gm.name.length > 16 ? 72 : 92,
                lineHeight: 0.95,
                marginTop: 10,
              }}
            >
              {drawable(gm.name, 'GM')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 22 }}>
              {teams.map((team) => (
                <TeamTag key={team} code={team} />
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            <GradeStamp grade={record.grade} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontFamily: mono, fontSize: 34 }}>{record.score.toFixed(1)}</div>
              <div style={{ fontSize: 20, color: color.secondary }}>
                {gm.settled ? 'out of 100' : 'provisional'}
              </div>
            </div>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            padding: '36px 48px 30px 40px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            {facts.map(([label, value]) => (
              <div key={label} style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ fontSize: 22, color: color.secondary }}>{label}</div>
                <div style={{ fontFamily: display, fontWeight: 700, fontSize: 76, lineHeight: 1 }}>
                  {value}
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 22, color: color.secondary, marginBottom: 6 }}>Best picks</div>
            {gm.best.slice(0, 3).map((pick) => (
              <div
                key={`${pick.season} ${pick.overall}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 20,
                  height: 92,
                  borderTop: `1px solid ${color.border}`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    width: 80,
                    fontFamily: display,
                    fontWeight: 700,
                    fontSize: 52,
                  }}
                >
                  {pick.overall}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      ...oneLine,
                      fontFamily: display,
                      fontWeight: 700,
                      fontSize: 42,
                      lineHeight: 1.1,
                    }}
                  >
                    {drawable(pick.name, 'Player')}
                  </div>
                  <div
                    style={{ fontSize: 20, color: color.secondary }}
                  >{`${pick.season} draft`}</div>
                </div>
                <PositionBlock position={pick.group} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Frame>
  );
}
