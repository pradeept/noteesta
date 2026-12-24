'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  XIcon,
  ExamIcon,
  TrophyIcon,
  ArrowCounterClockwiseIcon,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/components/app-providers';
import { CitationButton } from '@/components/citation-button';
import { useNotesGuard } from '@/components/notes-save-guard';
import { quizRequest } from '@/lib/api';
import { ApiError } from '@/lib/session';
import type { Citation, QuizOutline, QuizSummary, QuizTopic, SavedQuiz } from '@/lib/types';

type Props = { pillId: string; onCitation: (citation: Citation) => void };
const pending = (q: QuizSummary) => q.status === 'queued' || q.status === 'generating';

export default function QuizWorkspace({ pillId, onCitation }: Props) {
  const { user } = useSession();
  const client = useQueryClient();
  const { flushNotes } = useNotesGuard();
  const key = ['user', user?.id, 'quizzes', pillId];
  const [open, setOpen] = useState('');
  const listTitle = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useState('');
  const list = useQuery({
    queryKey: key,
    queryFn: () => quizRequest<QuizSummary[]>(pillId),
    refetchInterval: (q) => (q.state.data?.some(pending) ? 2000 : false),
  });
  const outline = useQuery({
    queryKey: [...key, 'topics'],
    refetchOnMount: 'always',
    queryFn: async () => {
      await flushNotes();
      return quizRequest<QuizOutline>(pillId, '/topics');
    },
    refetchOnWindowFocus: false,
  });
  const refresh = () => client.invalidateQueries({ queryKey: key, exact: true });
  const retry = useMutation({
    mutationFn: (id: string) => quizRequest(pillId, `/${id}/retry`, 'POST'),
    onSuccess: refresh,
  });
  if (open)
    return (
      <TakeQuiz
        key={open}
        pillId={pillId}
        quizId={open}
        onCitation={onCitation}
        close={() => {
          setOpen('');
          requestAnimationFrame(() => listTitle.current?.focus());
          void refresh();
        }}
      />
    );
  return (
    <section className="quiz-workspace">
      <h2>Create a quiz</h2>
      <p className="quiz-hint">Choose what to practise from your saved notes.</p>
      {message && <p role="status">{message}</p>}
      {outline.isFetching ? (
        <p role="status">Loading saved topics…</p>
      ) : outline.error ? (
        <p role="alert">
          {outline.error.message}{' '}
          <button type="button" onClick={() => void outline.refetch()}>
            Retry
          </button>
        </p>
      ) : (
        outline.data && (
          <QuizBuilder
            key={outline.data.revisionId}
            outline={outline.data}
            pillId={pillId}
            onStale={async () => {
              setMessage('Your notes changed. Review the updated topics before generating.');
              await outline.refetch();
            }}
            onCreated={async () => {
              setMessage('Quiz added to your saved quizzes.');
              await refresh();
            }}
          />
        )
      )}
      <h2 ref={listTitle} tabIndex={-1} className="quiz-list-title">
        Saved quizzes
      </h2>
      {list.isPending && <p role="status">Loading quizzes…</p>}
      {list.error && (
        <p role="alert">
          {list.error.message}{' '}
          <button type="button" onClick={() => void list.refetch()}>
            Retry
          </button>
        </p>
      )}
      {list.data?.length === 0 && <p className="text-sm text-muted">No saved quizzes yet.</p>}
      {retry.error && <p role="alert">{retry.error.message}</p>}
      <ul className="quiz-list">
        {list.data?.map((q) => (
          <li key={q.id} data-status={q.status}>
            <ExamIcon size={30} weight="duotone" aria-hidden="true" />
            <div>
              <strong>{q.title}</strong>
              <p>
                {q.count} {q.count === 1 ? 'question' : 'questions'}{' '}
                {q.difficulty && `· ${q.difficulty}`} ·{' '}
                {pending(q)
                  ? 'Generating…'
                  : q.status === 'failed'
                    ? q.error || 'Generation failed'
                    : q.answered === q.count
                      ? `Score ${q.score}/${q.count}`
                      : `${q.answered} answered`}
              </p>
            </div>
            {q.status === 'ready' && (
              <button type="button" className="secondary-button" onClick={() => setOpen(q.id)}>
                {q.answered === q.count ? 'View result' : q.answered ? 'Resume' : 'Start quiz'}
              </button>
            )}
            {q.status === 'failed' && (
              <button
                type="button"
                className="secondary-button"
                disabled={retry.isPending}
                onClick={() => retry.mutate(q.id)}
              >
                Retry quiz
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuizBuilder({
  pillId,
  outline,
  onCreated,
  onStale,
}: {
  pillId: string;
  outline: QuizOutline;
  onCreated: () => Promise<void>;
  onStale: () => Promise<void>;
}) {
  const { topics, revisionId } = outline;
  const roots = topics.filter((t) => !t.parents.length);
  const recommended = topics.filter((t) => t.recommended);
  const [selected, setSelected] = useState(() =>
    (recommended.length ? recommended : roots).map((t) => t.id),
  );
  const [count, setCount] = useState('5');
  const [difficulty, setDifficulty] = useState('medium');
  const request = useRef({ signature: '', id: '' });
  const create = useMutation({
    mutationFn: () => {
      const body = { topics: selected, revisionId, count: Number(count), difficulty };
      const signature = JSON.stringify(body);
      if (signature !== request.current.signature)
        request.current = { signature, id: crypto.randomUUID() };
      return quizRequest(pillId, '', 'POST', { ...body, requestId: request.current.id });
    },
    onSuccess: async () => {
      request.current.signature = '';
      await onCreated();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await onStale();
    },
  });
  function checkbox(t: QuizTopic, group: string) {
    const id = `quiz-${group}-${t.id}`;
    const included = t.parents.some((id) => selected.includes(id));
    return (
      <label
        className="quiz-topic"
        htmlFor={id}
        key={t.id}
        style={{ marginInlineStart: Math.min(t.parents.length, 4) * 12 }}
      >
        <input
          id={id}
          type="checkbox"
          checked={included || selected.includes(t.id)}
          disabled={included}
          onChange={(e) =>
            setSelected(
              e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id),
            )
          }
        />
        <span>{t.title}</span>
      </label>
    );
  }
  return (
    <form
      className="quiz-builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (selected.length && !create.isPending) create.mutate();
      }}
    >
      <fieldset className="quiz-topics" disabled={create.isPending}>
        <legend className="sr-only">Topics</legend>
        <label className="quiz-topic" htmlFor="quiz-whole-note">
          <input
            id="quiz-whole-note"
            type="checkbox"
            checked={roots.length > 0 && roots.every((t) => selected.includes(t.id))}
            disabled={!roots.length}
            onChange={(e) => setSelected(e.target.checked ? roots.map((t) => t.id) : [])}
          />
          <span>Whole note</span>
        </label>
        {recommended.length > 0 && (
          <div className="quiz-topic-group">
            <h3>Recommended sections</h3>
            {recommended.map((t) => checkbox(t, 'recommended'))}
          </div>
        )}
        <details className="quiz-topic-group">
          <summary>All headings and sections</summary>
          {topics.map((t) => checkbox(t, 'outline'))}
        </details>
      </fieldset>
      {!selected.length ? (
        <p role="status">
          {topics.length
            ? 'Select at least one topic.'
            : 'Add a heading to your notes to create a quiz.'}
        </p>
      ) : null}
      <fieldset className="quiz-settings" disabled={create.isPending}>
        <legend className="sr-only">Quiz settings</legend>
        <label className="field" htmlFor="quiz-count">
          Questions
          <input
            id="quiz-count"
            type="number"
            min={1}
            max={20}
            required
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
        <label className="field" htmlFor="quiz-difficulty">
          Difficulty
          <select
            id="quiz-difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
      </fieldset>
      {create.error && <p role="alert">{create.error.message}</p>}
      <button
        type="submit"
        className="primary-button"
        disabled={!selected.length || create.isPending}
      >
        <ExamIcon size={20} aria-hidden="true" />
        {create.isPending ? 'Creating…' : 'Generate quiz'}
      </button>
    </form>
  );
}

function TakeQuiz({
  pillId,
  quizId,
  onCitation,
  close,
}: Props & { quizId: string; close: () => void }) {
  const { user } = useSession();
  const client = useQueryClient();
  const key = ['user', user?.id, 'quiz', pillId, quizId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => quizRequest<SavedQuiz>(pillId, `/${quizId}`),
  });
  const [review, setReview] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const resetButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const quiz = query.data;
  const index = review ?? quiz?.answered ?? 0;
  const q = quiz?.questions[index];
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const answered = q?.selected !== undefined;
  const ready = Boolean(quiz);
  useEffect(() => {
    if (!ready) return;
    const target = answered ? feedback.current : heading.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [index, answered, ready]);
  const save = useMutation({
    mutationFn: (choice: number | 'reset') =>
      choice === 'reset'
        ? quizRequest<SavedQuiz>(pillId, `/${quizId}/reset`, 'POST', { attempt: quiz!.attempt })
        : quizRequest<SavedQuiz>(pillId, `/${quizId}/answer`, 'PUT', {
            attempt: quiz!.attempt,
            index,
            choice,
          }),
    onSuccess: (result, choice) => {
      client.setQueryData(key, result);
      void client.invalidateQueries({
        queryKey: ['user', user?.id, 'quizzes', pillId],
        exact: true,
      });
      setReview(choice === 'reset' ? null : index);
      setConfirm(false);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setReview(null);
        await query.refetch();
      }
    },
  });
  return (
    <section className="quiz-workspace quiz-attempt">
      <button type="button" className="secondary-button" onClick={close}>
        <ArrowLeftIcon size={18} /> Back to quizzes
      </button>
      {query.isLoading && <p role="status">Opening quiz…</p>}
      {query.error && (
        <p role="alert">
          {query.error.message}{' '}
          <button type="button" onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      )}
      {save.error && <p role="alert">{save.error.message}</p>}
      {quiz && (
        <>
          <div className="quiz-attempt-meta">
            {q && (
              <p>
                Question {index + 1} of {quiz.count}
              </p>
            )}
            <span className="quiz-topic-tag" title={quiz.title}>
              {quiz.title}
            </span>
          </div>
          {q && (
            <>
              <progress
                className="quiz-progress"
                aria-label="Questions answered"
                value={quiz.answered}
                max={quiz.count}
              />
              <h2 ref={heading} tabIndex={-1}>
                {q.question}
              </h2>
              <div className="quiz-options">
                {q.choices.map((choice, i) => (
                  <button
                    type="button"
                    key={choice}
                    aria-pressed={q.selected === i}
                    disabled={save.isPending || q.selected !== undefined}
                    className={
                      q.correctIndex === i ? 'correct' : q.selected === i ? 'incorrect' : ''
                    }
                    onClick={() => save.mutate(i)}
                  >
                    <span>{String.fromCharCode(65 + i)}</span>
                    {choice}
                    {q.correctIndex === i ? (
                      <CheckIcon size={20} weight="bold" aria-label="Correct" />
                    ) : q.selected === i ? (
                      <XIcon size={20} aria-label="Incorrect" />
                    ) : null}
                  </button>
                ))}
              </div>
              {q.selected !== undefined && (
                <div
                  className="answer-feedback"
                  ref={feedback}
                  tabIndex={-1}
                  role="status"
                  data-correct={q.selected === q.correctIndex}
                >
                  <strong>
                    {q.selected === q.correctIndex
                      ? 'Correct.'
                      : `Correct answer: ${q.choices[q.correctIndex!]}.`}
                  </strong>
                  <p>{q.explanation}</p>
                  {q.excerpt && (
                    <>
                      <blockquote>{q.excerpt}</blockquote>
                      <SavedPassage
                        key={index}
                        pillId={pillId}
                        quizId={quizId}
                        index={index}
                        heading={q.heading!}
                      />
                    </>
                  )}
                  {q.citations?.length ? (
                    <div className="material-citations">
                      Sources{' '}
                      {q.citations.map((citation, i) => (
                        <CitationButton
                          key={JSON.stringify(citation)}
                          citation={citation}
                          index={i + 1}
                          onOpen={onCitation}
                        />
                      ))}
                    </div>
                  ) : null}
                  <button type="button" className="primary-button" onClick={() => setReview(null)}>
                    {index + 1 === quiz.count ? 'View score' : 'Next question'}
                    <ArrowRightIcon size={17} />
                  </button>
                </div>
              )}
            </>
          )}
          {quiz.answered === quiz.count && !q && (
            <div className="quiz-result">
              <TrophyIcon size={44} weight="duotone" aria-hidden="true" />
              <h2 tabIndex={-1} ref={heading}>
                Score {quiz.score} / {quiz.count}
              </h2>
              {confirm ? (
                <div className="quiz-confirm">
                  <p>Clear your answers and score for this quiz?</p>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={save.isPending}
                    onClick={() => save.mutate('reset')}
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={save.isPending}
                    ref={cancelButton}
                    onClick={() => {
                      setConfirm(false);
                      requestAnimationFrame(() => resetButton.current?.focus());
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="secondary-button"
                  ref={resetButton}
                  onClick={() => {
                    setConfirm(true);
                    requestAnimationFrame(() => cancelButton.current?.focus());
                  }}
                >
                  <ArrowCounterClockwiseIcon /> Reset progress
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SavedPassage({
  pillId,
  quizId,
  index,
  heading,
}: {
  pillId: string;
  quizId: string;
  index: number;
  heading: string;
}) {
  const [open, setOpen] = useState(false);
  const { user } = useSession();
  const query = useQuery({
    queryKey: ['user', user?.id, 'quiz-passage', pillId, quizId, index],
    enabled: open,
    queryFn: () => quizRequest<{ text: string }>(pillId, `/${quizId}/questions/${index}/passage`),
  });
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Saved passage · {heading}</summary>
      {query.error ? (
        <p role="alert">{query.error.message}</p>
      ) : (
        <p className="whitespace-pre-wrap">{query.data?.text ?? 'Loading passage…'}</p>
      )}
    </details>
  );
}
