'use client';

import { useRef, useState } from 'react';
import { PlantDiagram, type Topic } from './plant-diagram';

type Evidence = { title: string; locator: string; excerpt: string };
const concepts = [
  { topic: 'Light', caption: 'Chlorophyll catches light.' },
  { topic: 'Water', caption: 'The oxygen comes from water!' },
  { topic: 'Carbon', caption: 'Carbon goes into sugar.' },
] as const;

export function EvidenceButton({ topic, evidence }: { topic: Topic; evidence: Evidence }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="citation"
        aria-haspopup="dialog"
        aria-label={`View evidence for ${topic}: ${evidence.title}`}
        onClick={(event) => {
          // Native dialogs restore the element focused when showModal is called.
          event.currentTarget.focus({ preventScroll: true });
          dialog.current?.showModal();
        }}
      >
        [{concepts.findIndex((item) => item.topic === topic) + 1}]
      </button>
      <dialog ref={dialog} className="evidence panel" aria-label={evidence.title}>
        <span className="tag">{evidence.locator}</span>
        <h3>{evidence.title}</h3>
        <blockquote>{evidence.excerpt}</blockquote>
        <button type="button" className="primary" onClick={() => dialog.current?.close()}>
          Return to note
        </button>
      </dialog>
    </>
  );
}

export function NotebookSample({ evidence }: { evidence: Record<Topic, Evidence> }) {
  const [active, setActive] = useState<(typeof concepts)[number]>(concepts[0]);
  return (
    <section className="paper" aria-label="Photosynthesis sample">
      <div className="paper-title">
        <span>Photosynthesis</span>
        <small>BIO 101</small>
      </div>
      <PlantDiagram active={active.topic} />
      <div className="row" role="group" aria-label="Choose a concept">
        {concepts.map((concept) => (
          <button
            key={concept.topic}
            type="button"
            aria-pressed={concept === active}
            onClick={() => setActive(concept)}
          >
            {concept.topic}
          </button>
        ))}
      </div>
      <div className="caption">
        <span aria-live="polite">{active.caption}</span>{' '}
        <EvidenceButton key={active.topic} topic={active.topic} evidence={evidence[active.topic]} />
      </div>
    </section>
  );
}
