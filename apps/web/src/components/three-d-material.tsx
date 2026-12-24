'use client';

import { useThreeD } from '@/lib/queries';
import { CitationButton } from '@/components/citation-button';
import { ThreeDViewer } from '@/components/three-d-viewer';
import { CubeIcon } from '@phosphor-icons/react';
import type { Citation, ThreeDMetadata } from '@/lib/types';

export function ThreeDMaterial({
  pillId,
  metadata,
  onCitation,
}: {
  pillId: string;
  metadata?: ThreeDMetadata | null;
  onCitation: (citation: Citation) => void;
}) {
  const query = useThreeD(pillId, metadata?.status === 'ready');
  const javascript = query.data?.javascript;
  const error = query.error?.message;

  if (!metadata || metadata.status === 'unavailable') {
    return (
      <section className="three-d-material empty-material" aria-label="Interactive 3D model">
        <CubeIcon weight="duotone" size={40} aria-hidden="true" />
        <h2>Interactive 3D</h2>
        <p>{metadata?.reason ?? 'No 3D model is available. Regenerate this Pill to try again.'}</p>
      </section>
    );
  }

  return (
    <section className="three-d-material" aria-label="Interactive 3D model">
      <h2>
        <CubeIcon weight="duotone" aria-hidden="true" />
        {metadata.title ?? 'Interactive 3D'}
      </h2>
      <p>{metadata.description}</p>
      {javascript ? (
        <ThreeDViewer javascript={javascript} title={metadata.title ?? 'Interactive 3D model'} />
      ) : error ? (
        <div role="alert">
          <p>{error}</p>
          <button
            className="secondary-button"
            type="button"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Retry model
          </button>
        </div>
      ) : (
        <p role="status">Loading saved 3D model…</p>
      )}
      {metadata.citations.length ? (
        <div className="material-citations">
          <span>Sources</span>
          {metadata.citations.map((citation, index) => (
            <CitationButton
              key={`${citation.sourceId}-${citation.locator}`}
              citation={citation}
              index={index + 1}
              onOpen={onCitation}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
