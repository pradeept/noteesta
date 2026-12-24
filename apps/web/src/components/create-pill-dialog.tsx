'use client';

import { useEffect, useRef, useState } from 'react';
import {
  FileArrowUpIcon,
  LinkIcon,
  XIcon,
  CardsIcon,
  CubeIcon,
  PathIcon,
  ListChecksIcon,
  CheckCircleIcon,
  SparkleIcon,
} from '@phosphor-icons/react';
import type { CreatePillInput, MaterialKey, WebsitePage } from '@/lib/types';
import { WebsiteSourcePicker } from '@/components/website-source-picker';

const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

function isYouTubeShortsLink(value: string) {
  try {
    const url = new URL(value);
    return youtubeHosts.has(url.hostname) && /^\/shorts(?:\/|$)/i.test(url.pathname);
  } catch {
    return false;
  }
}

const optionalMaterials: Array<{
  value: MaterialKey;
  label: string;
  description: string;
  icon: typeof CardsIcon;
}> = [
  {
    value: 'flashcards',
    label: 'Flashcards',
    description: 'Short recall prompts',
    icon: CardsIcon,
  },
  {
    value: 'trueFalse',
    label: 'True or false',
    description: 'Check common misconceptions',
    icon: ListChecksIcon,
  },
  {
    value: 'roadmap',
    label: 'Study roadmap',
    description: 'A suggested study order',
    icon: PathIcon,
  },
  {
    value: 'threeD',
    icon: CubeIcon,
    label: 'Interactive 3D',
    description: 'A cited spatial model when sources support one',
  },
];

export function CreatePillDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreatePillInput) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [websitePages, setWebsitePages] = useState<WebsitePage[]>([]);
  const [webPending, setWebPending] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [materials, setMaterials] = useState<MaterialKey[]>(['notes', 'flashcards']);
  const [detailLevel, setDetailLevel] = useState<CreatePillInput['detailLevel']>('balanced');
  const [learnerLevel, setLearnerLevel] = useState<CreatePillInput['learnerLevel']>('intermediate');
  const [targetExamDate, setTargetExamDate] = useState('');
  const [studyHoursPerDay, setStudyHoursPerDay] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const isShortsLink = isYouTubeShortsLink(youtubeUrl);
  const summary = [
    files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'}` : '',
    youtubeUrl.trim() && !isShortsLink ? 'YouTube lesson' : '',
    websitePages.length
      ? `${websitePages.length} website ${websitePages.length === 1 ? 'page' : 'pages'}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  function addFiles(incoming: File[]) {
    setFiles((current) => [
      ...current,
      ...incoming.filter(
        (file) =>
          !current.some(
            (existing) =>
              existing.name === file.name &&
              existing.size === file.size &&
              existing.lastModified === file.lastModified,
          ),
      ),
    ]);
    setError('');
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function toggleMaterial(material: MaterialKey) {
    setMaterials((current) =>
      current.includes(material)
        ? current.filter((item) => item !== material)
        : [...current, material],
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || isShortsLink) return;
    if (webPending) {
      setError('Review your website links or cancel the review before creating the Pill.');
      return;
    }
    if (!files.length && !youtubeUrl.trim() && !websitePages.length) {
      setError('Add at least one file, YouTube link, or website page.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        title: title.trim(),
        subject: subject.trim(),
        youtubeUrl: youtubeUrl.trim() || undefined,
        websiteUrls: websitePages.map((page) => page.url),
        files,
        selectedMaterials: materials,
        detailLevel,
        learnerLevel,
        targetExamDate: targetExamDate || undefined,
        studyHoursPerDay: studyHoursPerDay ? Number(studyHoursPerDay) : undefined,
      });
      setTitle('');
      setSubject('');
      setYoutubeUrl('');
      setWebsitePages([]);
      setFiles([]);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Study Pill could not be created.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog create-dialog"
      aria-labelledby="create-pill-title"
      onClose={(event) => {
        if (open && event.target === event.currentTarget) onClose();
      }}
    >
      <form onSubmit={submit} aria-busy={submitting}>
        <div className="dialog-header">
          <div>
            <p className="dialog-kicker">New Study Pill</p>
            <h2 id="create-pill-title">What are you learning?</h2>
          </div>
          <button
            type="button"
            className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close"
          >
            <XIcon size={19} />
          </button>
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
          data-modal-scroll
        >
          <fieldset
            disabled={submitting}
            className="dialog-body create-body m-0 border-0 [padding:26px_30px_30px] gap-7 max-[761px]:p-5.5 max-[761px]:gap-6"
          >
            <section className="form-section">
              <h3>Give it a name</h3>
              <div className="field-row gap-4.5 max-[761px]:[grid-template-columns:1fr] max-[761px]:gap-3.5">
                <label
                  htmlFor="pill-title"
                  className="field gap-[9px] text-[13px] font-[550] min-w-0"
                >
                  <span>Title</span>
                  <input
                    id="pill-title"
                    required
                    maxLength={100}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Cell biology, lecture 4"
                  />
                </label>
                <label
                  htmlFor="pill-subject"
                  className="field gap-[9px] text-[13px] font-[550] min-w-0"
                >
                  <span>Subject</span>
                  <input
                    id="pill-subject"
                    required
                    maxLength={60}
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Biology"
                  />
                </label>
              </div>

              <details className="optional-settings mt-[18px] [&_summary]:cursor-pointer [&_summary]:text-muted [&_summary]:text-xs [&_summary]:[padding:6px_0] [&_summary_span]:ml-[7px] [&_summary_span]:text-[11px] [&_.field-row]:mt-[14px]">
                <summary>
                  Add a study schedule <span>Optional</span>
                </summary>
                <div className="field-row gap-4.5 max-[761px]:[grid-template-columns:1fr] max-[761px]:gap-3.5">
                  <label
                    htmlFor="target-exam-date"
                    className="field gap-[9px] text-[13px] font-[550] min-w-0"
                  >
                    <span>
                      Target exam date <small>(optional)</small>
                    </span>
                    <input
                      id="target-exam-date"
                      type="date"
                      value={targetExamDate}
                      onChange={(event) => setTargetExamDate(event.target.value)}
                    />
                  </label>
                  <label
                    htmlFor="study-hours-per-day"
                    className="field gap-[9px] text-[13px] font-[550] min-w-0"
                  >
                    <span>
                      Study hours per day <small>(optional)</small>
                    </span>
                    <input
                      id="study-hours-per-day"
                      type="number"
                      min="0.25"
                      max="16"
                      step="0.25"
                      value={studyHoursPerDay}
                      onChange={(event) => setStudyHoursPerDay(event.target.value)}
                      placeholder="1.5"
                    />
                  </label>
                </div>
              </details>
            </section>
            <section className="form-section">
              <h3>
                Add your sources{' '}
                <span className="required-label text-[11px] font-medium text-muted ml-[7px]">
                  Required
                </span>
              </h3>
              <p className="section-help [margin:-7px_0_18px] text-muted text-[13px] leading-[1.65]">
                Combine files, a YouTube lesson, and website pages in the same Study Pill.
              </p>
              <div className="source-inputs bg-transparent p-0">
                <label
                  htmlFor="source-files"
                  className={dragging ? 'upload-zone dragging' : 'upload-zone'}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!submitting) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    if (!submitting) addFiles(Array.from(event.dataTransfer.files));
                  }}
                >
                  <FileArrowUpIcon size={24} weight="duotone" />
                  <span>
                    <strong>Drop your files here, or browse</strong>
                    <small>PDF, slides, notes, images, audio, or video</small>
                  </span>
                  <input
                    id="source-files"
                    type="file"
                    multiple
                    accept="audio/*,video/*,image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt,.md"
                    onChange={(event) => {
                      addFiles(Array.from(event.target.files ?? []));
                      event.target.value = '';
                    }}
                  />
                </label>
                {files.length ? (
                  <ul
                    className="file-list gap-[0] mt-[12px] [&_li]:items-center [&_li]:[padding:8px_0] [&_li]:text-xs [&_li]:[border-bottom:1px_solid_var(--line)] [&_li_>_span]:overflow-hidden [&_li_>_span]:text-ellipsis [&_li_>_span]:whitespace-nowrap [&_li_>_span]:[flex:1] [&_li_>_small]:flex-none"
                    aria-label="Selected files"
                  >
                    {files.map((file) => (
                      <li key={`${file.name}-${file.size}-${file.lastModified}`}>
                        <CheckCircleIcon size={18} weight="fill" aria-hidden="true" />
                        <span>{file.name}</span>
                        <small>{formatBytes(file.size)}</small>
                        <button
                          type="button"
                          className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
                          aria-label={`Remove ${file.name}`}
                          onClick={() =>
                            setFiles((current) => current.filter((item) => item !== file))
                          }
                        >
                          <XIcon size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="source-divider [margin:18px_0] text-xs">
                  <span>and / or</span>
                </div>
                <label
                  htmlFor="youtube-url"
                  className="field gap-[9px] text-[13px] font-[550] min-w-0 youtube-field"
                >
                  <span>YouTube link</span>
                  <span className="input-with-icon">
                    <LinkIcon size={17} aria-hidden="true" />
                    <input
                      id="youtube-url"
                      type="url"
                      value={youtubeUrl}
                      aria-describedby={isShortsLink ? 'youtube-shorts-error' : 'youtube-link-help'}
                      aria-invalid={isShortsLink}
                      onChange={(event) => {
                        setYoutubeUrl(event.target.value);
                        setError('');
                      }}
                      placeholder="https://youtube.com/watch?v=..."
                    />
                  </span>
                </label>
                {isShortsLink ? (
                  <p className="form-error" id="youtube-shorts-error" role="alert">
                    YouTube Shorts aren’t supported. Add a regular YouTube video link.
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted" id="youtube-link-help">
                    Noteesta uses English captions. Attach slides or screenshots for details shown
                    only on screen.
                  </p>
                )}
                <WebsiteSourcePicker
                  pages={websitePages}
                  onChange={setWebsitePages}
                  onPendingChange={setWebPending}
                />
              </div>
            </section>
            <section className="form-section">
              <fieldset className="material-fieldset">
                <legend>Build your study kit</legend>
                <p className="included-notes [&_svg]:flex-none [&_svg]:text-accent [&_svg]:mt-[1px]">
                  <CheckCircleIcon size={18} weight="fill" /> Cited notes and useful visuals are
                  always included.
                </p>
                <div className="material-grid gap-2.5 max-[761px]:[grid-template-columns:1fr] max-[761px]:gap-3.5">
                  {optionalMaterials.map((material) => (
                    <label
                      key={material.value}
                      htmlFor={`material-${material.value}`}
                      className="check-choice"
                    >
                      <input
                        id={`material-${material.value}`}
                        type="checkbox"
                        checked={materials.includes(material.value)}
                        onChange={() => toggleMaterial(material.value)}
                      />
                      <material.icon size={24} weight="duotone" aria-hidden="true" />
                      <span>
                        <strong>{material.label}</strong>
                        <small>{material.description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </section>
            <section className="form-section">
              <h3>Make it yours</h3>
              <div className="field-row gap-4.5 max-[761px]:[grid-template-columns:1fr] max-[761px]:gap-3.5">
                <label
                  htmlFor="detail-level"
                  className="field gap-[9px] text-[13px] font-[550] min-w-0"
                >
                  <span>Detail level</span>
                  <select
                    id="detail-level"
                    value={detailLevel}
                    onChange={(event) =>
                      setDetailLevel(event.target.value as CreatePillInput['detailLevel'])
                    }
                  >
                    <option value="concise">Concise</option>
                    <option value="balanced">Balanced</option>
                    <option value="detailed">Detailed</option>
                  </select>
                </label>
                <label
                  htmlFor="learner-level"
                  className="field gap-[9px] text-[13px] font-[550] min-w-0"
                >
                  <span>Learner level</span>
                  <select
                    id="learner-level"
                    value={learnerLevel}
                    onChange={(event) =>
                      setLearnerLevel(event.target.value as CreatePillInput['learnerLevel'])
                    }
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </label>
              </div>
            </section>
          </fieldset>
        </div>

        <div className="dialog-footer">
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : (
            <p role="status">
              {webPending
                ? 'Finish reviewing website links'
                : summary || 'Add a file or link to begin.'}
            </p>
          )}
          <button
            type="submit"
            className="primary-button"
            disabled={submitting || isShortsLink || webPending}
          >
            <SparkleIcon size={18} weight="duotone" />
            {submitting ? 'Starting...' : 'Create Study Pill'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
