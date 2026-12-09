import { SparkleIcon } from '@phosphor-icons/react';
import { SourceIcon } from '@/components/source-icon';
import { WikipediaFactCard } from '@/components/wikipedia-fact-card';
import type { StudyPill } from '@/lib/types';

export function ProcessingView({
  pill,
  onStop,
  onRestart,
  recoveryPending,
}: {
  pill: StudyPill;
  onStop?: () => void;
  onRestart?: () => void;
  recoveryPending?: boolean;
}) {
  return (
    <section className="processing-view" aria-live="polite">
      <SparkleIcon size={30} weight="duotone" />
      <p>
        {pill.generationInterrupted
          ? 'Generation interrupted'
          : (pill.stage ?? 'Preparing your sources')}
      </p>
      <h1>{pill.title}</h1>
      <ul className="processing-sources" aria-label="Sources being processed">
        {pill.sources.map((source) => (
          <li key={source.id}>
            <SourceIcon kind={source.kind} size={15} />
            <span>{source.name}</span>
            {source.status === 'failed' ? <span>Skipped: {source.error}</span> : null}
          </li>
        ))}
      </ul>
      <div className="progress-line" aria-label={`${pill.progress}% complete`}>
        <span style={{ width: `${pill.progress}%` }} />
      </div>
      {pill.generationInterrupted ? (
        <>
          <small>
            The worker stopped responding. You can stop this run or restart from your saved sources.
          </small>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className="secondary-button"
              onClick={onStop}
              disabled={recoveryPending}
            >
              Stop generation
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={onRestart}
              disabled={recoveryPending}
            >
              Restart generation
            </button>
          </div>
        </>
      ) : (
        <small>{pill.progress}% complete. You can leave this page and come back.</small>
      )}
      <div className="processing-fact">
        <WikipediaFactCard />
      </div>
      <div className="document-skeleton" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </section>
  );
}
