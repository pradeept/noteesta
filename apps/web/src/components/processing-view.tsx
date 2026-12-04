import { SparkleIcon } from '@phosphor-icons/react';
import { SourceIcon } from '@/components/source-icon';
import { WikipediaFactCard } from '@/components/wikipedia-fact-card';
import type { StudyPill } from '@/lib/types';

export function ProcessingView({ pill }: { pill: StudyPill }) {
  return (
    <section className="processing-view" aria-live="polite">
      <SparkleIcon size={30} weight="duotone" />
      <p>{pill.stage ?? 'Preparing your sources'}</p>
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
      <small>{pill.progress}% complete. You can leave this page and come back.</small>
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
