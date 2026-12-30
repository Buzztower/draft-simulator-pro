import { expect, it } from 'vitest';
import pipelineTeams from '../../../scripts/pipeline/teams.json';
import { TEAMS } from './teams';

it('keeps the pipeline team list identical to the app', () => {
  expect(pipelineTeams).toEqual(TEAMS);
});
