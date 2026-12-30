import type { ComponentProps } from 'react';
import { Select } from '@/components/ui/Field';
import { TEAMS } from '@/lib/draft/teams';

const sorted = TEAMS.toSorted((a, b) => a.code.localeCompare(b.code));

export function TeamSelect({ empty, ...props }: ComponentProps<'select'> & { empty: string }) {
  return (
    <Select {...props}>
      <option value="">{empty}</option>
      {sorted.map((team) => (
        <option key={team.code} value={team.code}>
          {team.code} {team.name}
        </option>
      ))}
    </Select>
  );
}
