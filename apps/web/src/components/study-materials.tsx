'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  FlagPennantIcon,
  ArrowsClockwiseIcon,
  CardsIcon,
  XIcon,
  NotebookIcon,
} from '@phosphor-icons/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CitationButton } from '@/components/citation-button';
import { FlowVisual } from '@/components/flow-visual';
import { ThreeDMaterial } from '@/components/three-d-material';
import type {
  Citation,
  MaterialKey,
  StudyArtifact,
  VisualSpec,
  Mcq,
  TrueFalseQuestion,
} from '@/lib/types';

const QuizWorkspace = dynamic(() => import('@/components/quiz-workspace'));

const NotesEditor = dynamic(
  () => import('@/components/notes-editor').then((module) => module.NotesEditor),
  { ssr: false, loading: () => <p role="status">Opening notes editor…</p> },
);

const tabLabels: Record<MaterialKey, string> = {
  notes: 'Notes',
  flashcards: 'Flashcards',
  mcqs: 'Multiple choice',
  trueFalse: 'True or false',
  roadmap: 'Roadmap',
  threeD: 'Interactive 3D',
};

export function StudyMaterials({
  artifact,
  pillId,
  isDemo,
  selectedMaterials,
  onCitation,
  onVisual,
  onOutline,
  outline,
}: {
  artifact: StudyArtifact;
  pillId: string;
  isDemo: boolean;
  selectedMaterials: MaterialKey[];
  onCitation: (citation: Citation) => void;
  onVisual: (visual: VisualSpec) => void;
  onOutline: (outline: Array<{ id: string; title: string }>, words: number) => void;
  outline: Array<{ id: string; title: string }>;
}) {
  const reduce = useReducedMotion();
  const [active, setActive] = useState<MaterialKey>('notes');
  const tabs = useMemo(
    () =>
      [
        'notes',
        ...(isDemo ? [] : ['mcqs']),
        ...selectedMaterials.filter((item) => item !== 'notes' && (isDemo || item !== 'mcqs')),
      ] as MaterialKey[],
    [selectedMaterials, isDemo],
  );

  return (
    <>
      <nav className="material-tabs" aria-label="Study materials">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab}
            aria-pressed={active === tab}
            onClick={() => setActive(tab)}
          >
            {active === tab ? (
              <motion.span
                className="tab-indicator"
                layoutId="active-material"
                layoutDependency={active}
                transition={
                  reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 30 }
                }
              />
            ) : null}
            <span className="tab-label">
              {tab === 'mcqs' && !isDemo ? 'Quizzes' : tabLabels[tab]}
            </span>
            {tab === 'flashcards' ? <span>{artifact.flashcards.length}</span> : null}
          </button>
        ))}
      </nav>

      <div hidden={active !== 'notes'}>
        {outline.length ? (
          <select
            className="section-picker"
            aria-label="Jump to section"
            value=""
            onChange={(event) => {
              const section = document.getElementById(event.target.value);
              section?.scrollIntoView({ block: 'start' });
            }}
          >
            <option value="" disabled>
              Jump to section
            </option>
            {outline.map((section) => (
              <option key={section.id} value={section.id}>
                {section.title}
              </option>
            ))}
          </select>
        ) : null}
        {isDemo ? (
          <Notes artifact={artifact} onCitation={onCitation} onVisual={onVisual} />
        ) : (
          <NotesEditor
            pillId={pillId}
            onCitation={onCitation}
            onVisual={onVisual}
            onOutline={onOutline}
          />
        )}
      </div>
      <motion.div
        key={active}
        initial={reduce ? false : { y: 6 }}
        animate={{ y: 0 }}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
      >
        {active === 'flashcards' ? (
          <Flashcards artifact={artifact} onCitation={onCitation} />
        ) : null}
        {active === 'mcqs' ? (
          isDemo ? (
            <PracticeQuestions questions={artifact.mcqs} binary={false} onCitation={onCitation} />
          ) : (
            <QuizWorkspace pillId={pillId} onCitation={onCitation} />
          )
        ) : null}
        {active === 'trueFalse' ? (
          <PracticeQuestions questions={artifact.trueFalse} binary onCitation={onCitation} />
        ) : null}
        {active === 'roadmap' ? (
          <Roadmap
            artifact={artifact}
            sectionIds={outline.map((section) => section.id)}
            onOpen={(sectionId) => {
              setActive('notes');
              requestAnimationFrame(() => {
                document.getElementById(sectionId)?.scrollIntoView({ block: 'start' });
              });
            }}
          />
        ) : null}
        {active === 'threeD' ? (
          <ThreeDMaterial pillId={pillId} metadata={artifact.threeD} onCitation={onCitation} />
        ) : null}
      </motion.div>
    </>
  );
}

function Notes({
  artifact,
  onCitation,
  onVisual,
}: {
  artifact: StudyArtifact;
  onCitation: (citation: Citation) => void;
  onVisual: (visual: VisualSpec) => void;
}) {
  return (
    <div className="reading-content leading-[1.85] [&_h2]:mt-[40px] [&_h2]:text-[1.35em] [&_h2]:font-[650] [&_h2]:tracking-[-0.025em] [&_h3]:text-[1.1em] [&_h3]:font-[650] [&_h3]:[margin:28px_0_12px] [&_p]:max-w-[70ch] [&_strong]:font-[650] [&_pre]:overflow-x-auto [&_pre]:bg-surface [&_pre]:p-4.5 [&_pre]:rounded-[10px] [&_pre]:text-[0.85em] [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:[border-collapse:collapse] [&_table]:text-[0.9em] [&_th]:[padding:10px_14px] [&_th]:[border-bottom:1px_solid_var(--line)] [&_th]:text-left [&_td]:[padding:10px_14px] [&_td]:[border-bottom:1px_solid_var(--line)] [&_td]:text-left [&_blockquote]:[margin-inline:0] [&_blockquote]:[padding:16px_20px] [&_blockquote]:bg-surface [&_blockquote]:rounded-[10px] max-[761px]:text-[length:var(--reading-size,_17px)]">
      <div className="summary-block bg-surface [padding:24px_26px] rounded-xl [&_.summary-label]:flex [&_.summary-label]:gap-2 [&_.summary-label]:text-[13px] [&_.summary-label]:font-[650] [&_.summary-label]:mb-[10px] [&_p]:text-[0.94em] [&_p]:leading-[1.75] max-[761px]:[padding:20px]">
        <span className="summary-label [&::before]:[content:'✦'] [&::before]:text-[16px]">
          The big idea
        </span>
        <p>{artifact.summary}</p>
      </div>
      {artifact.sections.map((section, sectionIndex) => (
        <section id={section.id} key={section.id}>
          <h2>{section.title}</h2>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {withoutRepeatedHeading(section.markdown, section.title)}
          </ReactMarkdown>
          {sectionIndex === 1 && artifact.visuals[0] ? (
            <FlowVisual
              visual={artifact.visuals[0]}
              onExpand={() => onVisual(artifact.visuals[0])}
            />
          ) : null}
          <div className="section-citations" aria-label={`Sources for ${section.title}`}>
            <span>Sources</span>
            {section.citations.map((citation, index) => (
              <CitationButton
                key={`${citation.sourceId}-${citation.locator}-${citation.excerpt}`}
                citation={citation}
                index={index + 1}
                onOpen={onCitation}
              />
            ))}
          </div>
        </section>
      ))}
      <footer className="notes-footer mt-[42px] pt-[20px]">
        <span>Built only from this Study Pill&apos;s sources.</span>
        <span>Check a citation whenever the detail matters.</span>
      </footer>
    </div>
  );
}

function withoutRepeatedHeading(markdown: string, title: string): string {
  return markdown.replace(/^\s{0,3}#{1,3}\s+([^\n]+)\n*/, (heading, text: string) =>
    text
      .replace(/\s+#+\s*$/, '')
      .trim()
      .toLocaleLowerCase() === title.trim().toLocaleLowerCase()
      ? ''
      : heading,
  );
}

function Flashcards({
  artifact,
  onCitation,
}: {
  artifact: StudyArtifact;
  onCitation: (citation: Citation) => void;
}) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const card = artifact.flashcards[index];
  if (!card) return <EmptyMaterial label="flashcards" />;

  function move(next: number) {
    setIndex(
      (current) => (current + next + artifact.flashcards.length) % artifact.flashcards.length,
    );
    setRevealed(false);
  }

  return (
    <section className="practice-panel" aria-labelledby="flashcard-heading">
      <div className="practice-heading">
        <div>
          <h2 id="flashcard-heading">
            <CardsIcon weight="duotone" aria-hidden="true" /> Flashcards
          </h2>
        </div>
        <span role="status">
          Card {index + 1} of {artifact.flashcards.length}
        </span>
      </div>
      <button
        type="button"
        className="flashcard"
        aria-pressed={revealed}
        onClick={() => setRevealed((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <span key={card.id} className="card-sheet">
          <span className="card-face" aria-hidden={revealed}>
            <small>Question</small>
            <strong>{card.front}</strong>
            <span>
              <ArrowsClockwiseIcon aria-hidden="true" /> Flip for answer
            </span>
          </span>
          <span className="card-face card-back" aria-hidden={!revealed}>
            <small>Answer</small>
            <strong>{card.back}</strong>
            <span>
              <ArrowsClockwiseIcon aria-hidden="true" /> Flip for question
            </span>
          </span>
        </span>
      </button>
      <span className="sr-only" role="status">
        {revealed ? card.back : card.front}
      </span>
      <div className="practice-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={() => move(-1)}
          aria-label="Previous flashcard"
          disabled={artifact.flashcards.length === 1}
        >
          <ArrowLeftIcon size={17} /> Previous
        </button>
        <button
          type="button"
          className="primary-button"
          onClick={() => setRevealed((value) => !value)}
        >
          {revealed ? 'Show question' : 'Reveal answer'}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => move(1)}
          aria-label="Next flashcard"
          disabled={artifact.flashcards.length === 1}
        >
          Next <ArrowRightIcon size={17} />
        </button>
      </div>
      {revealed ? <MaterialCitations citations={card.citations} onCitation={onCitation} /> : null}
    </section>
  );
}

function PracticeQuestions({
  questions,
  binary,
  onCitation,
}: {
  questions: Mcq[] | TrueFalseQuestion[];
  binary: boolean;
  onCitation: (citation: Citation) => void;
}) {
  const [position, setPosition] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const question = questions[position];
  if (!question)
    return (
      <EmptyMaterial label={binary ? 'true or false questions' : 'multiple-choice questions'} />
    );
  const answer = answers[question.id];
  const choices = 'choices' in question ? question.choices : ['True', 'False'];
  const correctIndex = 'correctIndex' in question ? question.correctIndex : question.answer ? 0 : 1;

  return (
    <section className="practice-panel" aria-labelledby="practice-question">
      <div className="practice-heading">
        <div aria-live="polite">
          <p>
            {binary ? 'True or false' : 'Knowledge check'} · {position + 1} of {questions.length}
          </p>
          <h2 id="practice-question">
            {'question' in question ? question.question : question.statement}
          </h2>
        </div>
      </div>
      <div className={binary ? 'binary-options' : 'quiz-options'}>
        {choices.map((choice, index) => {
          const selected = answer === index;
          const correct = answer !== undefined && index === correctIndex;
          return (
            <button
              type="button"
              key={choice}
              className={correct ? 'correct' : selected ? 'incorrect' : ''}
              onClick={() => setAnswers({ ...answers, [question.id]: index })}
              aria-pressed={selected}
            >
              {binary ? null : <span>{String.fromCharCode(65 + index)}</span>}
              {choice}
              {correct ? (
                <CheckIcon size={18} weight="bold" aria-label="Correct" />
              ) : selected ? (
                <XIcon size={18} aria-label="Incorrect" />
              ) : null}
            </button>
          );
        })}
      </div>
      {answer !== undefined ? (
        <div className="answer-feedback" role="status" data-correct={answer === correctIndex}>
          <strong>
            {answer === correctIndex ? 'Correct.' : `Correct answer: ${choices[correctIndex]}.`}
          </strong>
          <p>{question.explanation}</p>
          <MaterialCitations citations={question.citations} onCitation={onCitation} />
        </div>
      ) : null}
      {questions.length > 1 ? (
        <div className="question-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={!position}
            onClick={() => setPosition(position - 1)}
          >
            <ArrowLeftIcon /> Previous
          </button>
          {position + 1 < questions.length ? (
            <button
              className="primary-button"
              type="button"
              onClick={() => setPosition(position + 1)}
            >
              Next <ArrowRightIcon />
            </button>
          ) : (
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                setAnswers({});
                setPosition(0);
              }}
            >
              Start over
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function Roadmap({
  artifact,
  onOpen,
  sectionIds,
}: {
  artifact: StudyArtifact;
  onOpen: (sectionId: string) => void;
  sectionIds: string[];
}) {
  if (!artifact.roadmap.length) return <EmptyMaterial label="roadmap" />;
  return (
    <section className="practice-panel" aria-labelledby="roadmap-heading">
      <div className="practice-heading">
        <div>
          <h2 id="roadmap-heading">Study roadmap</h2>
        </div>
        <span>
          {artifact.roadmap.length} {artifact.roadmap.length === 1 ? 'step' : 'steps'}
        </span>
      </div>
      <ol className="roadmap-list">
        {artifact.roadmap.map((item, index) => (
          <li key={item.id}>
            <span className="roadmap-marker" aria-hidden="true">
              <FlagPennantIcon size={16} weight="fill" />
            </span>
            <div>
              <small className="roadmap-step">Step {String(index + 1).padStart(2, '0')}</small>
              <strong>{item.title}</strong>
              <p>{item.description}</p>
            </div>
            <button
              type="button"
              className="roadmap-open"
              disabled={!sectionIds.includes(item.sectionId)}
              onClick={() => onOpen(item.sectionId)}
            >
              {sectionIds.includes(item.sectionId) ? 'Open notes' : 'Section removed from notes'}
              {sectionIds.includes(item.sectionId) ? <ArrowRightIcon aria-hidden="true" /> : null}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MaterialCitations({
  citations,
  onCitation,
}: {
  citations: Citation[];
  onCitation: (citation: Citation) => void;
}) {
  if (!citations.length) return null;
  return (
    <div className="material-citations">
      <span>Check the source</span>
      {citations.map((citation, index) => (
        <CitationButton
          key={`${citation.sourceId}-${citation.locator}-${citation.excerpt}`}
          citation={citation}
          index={index + 1}
          onOpen={onCitation}
        />
      ))}
    </div>
  );
}

function EmptyMaterial({ label }: { label: string }) {
  return (
    <section className="empty-material">
      <NotebookIcon weight="duotone" size={36} aria-hidden="true" />
      <h2>No {label} yet</h2>
      <p>Regenerate this Study Pill and include this material.</p>
    </section>
  );
}
