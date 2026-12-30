import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { PositionPill } from '@/components/ui/PositionPill';
import type { SimProspect } from '@/lib/simulator/types';
import { formatHeight } from './format';

/** nflverse column names, in the order people read them. */
const COMBINE: [key: string, label: string, unit: string][] = [
  ['athleticism_score', 'Athleticism score', ' of 10'],
  ['forty', '40-yard dash', ' s'],
  ['bench', 'Bench press', ' reps'],
  ['vertical', 'Vertical jump', ' in'],
  ['broad_jump', 'Broad jump', ' in'],
  ['cone', '3-cone drill', ' s'],
  ['shuttle', 'Shuttle', ' s'],
];

function Stats({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="border-t border-border">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-b border-border py-2">
          <dt className="text-label text-secondary">{label}</dt>
          <dd className="font-mono text-data tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const words = (raw: string) => {
  const spaced = raw.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

export default function ProspectDialog(props: {
  prospect: SimProspect;
  onClose: () => void;
  /** Missing when it is not the user's turn. */
  onDraft?: () => void;
}) {
  const { prospect } = props;
  const profile: [string, ReactNode][] = [
    ['Board rank', prospect.rank],
    ['Position rank', `${prospect.position} ${prospect.positionRank}`],
  ];
  if (prospect.heightIn) profile.push(['Height', formatHeight(prospect.heightIn)]);
  if (prospect.weightLb) profile.push(['Weight', `${prospect.weightLb} lb`]);
  const results = { ...(prospect.forty && { forty: prospect.forty }), ...prospect.combine };
  const combine = COMBINE.flatMap(([key, label, unit]): [string, string][] =>
    key in results ? [[label, `${results[key as keyof typeof results]}${unit}`]] : [],
  );
  const [season, stats] =
    Object.entries(prospect.stats ?? {}).sort(([a], [b]) => b.localeCompare(a))[0] ?? [];

  return (
    <Dialog
      title={prospect.name}
      kind="drawer"
      onClose={props.onClose}
      footer={
        props.onDraft && (
          <Button variant="primary" className="w-full" onClick={props.onDraft}>
            Draft {prospect.name}
          </Button>
        )
      }
    >
      <div className="grid gap-6">
        <p className="flex items-center gap-3">
          <PositionPill position={prospect.position} />
          {prospect.school}
        </p>
        {prospect.blurb && <p className="max-w-prose">{prospect.blurb}</p>}
        <Stats rows={profile} />
        {combine.length > 0 && (
          <section>
            <h3 className="mb-2 font-semibold">Combine</h3>
            <Stats rows={combine} />
          </section>
        )}
        {Object.entries(stats ?? {}).map(([category, values]) => (
          <section key={category}>
            <h3 className="mb-2 font-semibold">
              {words(category)}, {season}
            </h3>
            <Stats rows={Object.entries(values).map(([name, value]) => [words(name), value])} />
          </section>
        ))}
        {combine.length === 0 && !stats && (
          <p className="text-label text-secondary">No combine results or college stats yet.</p>
        )}
      </div>
    </Dialog>
  );
}
