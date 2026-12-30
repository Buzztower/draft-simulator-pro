import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { MockReportView } from '@/components/ui/MockReportView';
import { track } from '@/lib/analytics';
import type { MockReport } from '@/lib/simulator/report';
import { settingsQuery } from '@/lib/simulator/settings';
import type { SaveMockInput } from '@/lib/simulator/schemas';
import { forgetSavedDraft } from './useMockDraft';

/** Guests get an anonymous session here, at the last moment it is needed. */
async function save(input: SaveMockInput): Promise<string> {
  const { hasSupabase, createSupabaseBrowserClient } = await import('@/lib/supabase/browser');
  if (hasSupabase) {
    const { auth } = createSupabaseBrowserClient();
    const { data } = await auth.getSession();
    if (!data.session) {
      const { error } = await auth.signInAnonymously();
      if (error) throw new Error('We could not open a guest session to save this mock.');
    }
  }
  const response = await fetch('/api/mocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? 'The mock could not be saved. Try again.');
  return body.slug;
}

export default function FinishScreen(props: { report: MockReport; input: SaveMockInput }) {
  const { report, input } = props;
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);

  const attempt = useCallback(async () => {
    try {
      const slug = await save(input);
      forgetSavedDraft();
      // Replaces the draft room, so Back does not land on a finished draft.
      location.replace(`/mock/${slug}`);
    } catch (error) {
      const offline = error instanceof TypeError;
      setProblem(
        offline ? 'You look offline, so the mock is not saved yet.' : (error as Error).message,
      );
    }
  }, [input]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    track('mock_completed', {
      rounds: report.rounds,
      grade: report.overall?.letter ?? 'none',
    });
    void attempt();
  }, [attempt, report]);

  if (!problem) {
    return (
      <div className="grid h-full place-items-center">
        <p role="status" className="font-display text-heading font-semibold">
          Grading your draft
        </p>
      </div>
    );
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div
          role="alert"
          className="mb-8 flex flex-wrap items-center justify-between gap-4 border border-amber bg-surface p-4"
        >
          <p className="text-label">{problem} Your results are below.</p>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                setProblem(null);
                void attempt();
              }}
            >
              Save again
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                forgetSavedDraft();
                location.assign(
                  `/simulator/draft?${settingsQuery({ ...input.settings, seed: undefined })}`,
                );
              }}
            >
              Run it back
            </Button>
          </div>
        </div>
        <MockReportView report={report} />
      </div>
    </div>
  );
}
