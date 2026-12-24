'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { UserMenu } from '@/components/user-menu';
import { useSession } from '@/components/app-providers';
import {
  keys,
  usePills,
  usePill,
  useCollections,
  useCachedSetter,
  useWorkspaceMutations,
} from '@/lib/queries';
import { useRouter } from 'next/navigation';
import { useReducedMotion } from 'motion/react';
import { AlertDialog } from 'radix-ui';
import {
  PillIcon,
  BooksIcon,
  BookmarkSimpleIcon,
  ArrowUpRightIcon,
  PaperPlaneTiltIcon,
  QuotesIcon,
  ChatCircleDotsIcon,
  DownloadSimpleIcon,
  GearSixIcon,
  FolderOpenIcon,
  ListIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  PlusIcon,
  SidebarSimpleIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { Brand } from '@/components/brand';
import { CollectionNavigation } from '@/components/collection-navigation';
import { CreatePillDialog } from '@/components/create-pill-dialog';
import { FileLibraryDialog } from '@/components/file-library-dialog';
import { PillMetadataEditor } from '@/components/pill-metadata-editor';
import { ControlTip, ReadingSettingsDialog, ThemePicker } from '@/components/appearance-controls';
import { saveAppearance } from '@/lib/appearance';
import { VisualCanvas } from '@/components/flow-visual';
import { SourceIcon } from '@/components/source-icon';
import { StudyMaterials } from '@/components/study-materials';
import { NotesSaveGuard, useNotesGuard } from '@/components/notes-save-guard';
import { ProcessingView } from '@/components/processing-view';
import type {
  ChatAnswer,
  Citation,
  Collection,
  CreatePillInput,
  StudyPill,
  Source,
  VisualSpec,
} from '@/lib/types';

export function StudyShell({ initialPillId }: { initialPillId: string }) {
  const { user } = useSession();
  return (
    <NotesSaveGuard key={user?.id}>
      <StudyShellContent initialPillId={initialPillId} />
    </NotesSaveGuard>
  );
}

function StudyShellContent({ initialPillId }: { initialPillId: string }) {
  const router = useRouter();
  const { user } = useSession();
  const { flushNotes } = useNotesGuard();
  const pillsQuery = usePills();
  const collectionsQuery = useCollections();
  const mutations = useWorkspaceMutations();
  const pills = pillsQuery.data ?? [];
  const setPills = useCachedSetter<StudyPill>(keys.pills(user?.id));
  const collections = collectionsQuery.data ?? [];
  const setCollections = useCachedSetter<Collection>(keys.collections(user?.id));
  const [activeId, setActiveId] = useState(initialPillId);
  const [editedNotes, setEditedNotes] = useState<{
    pillId: string;
    outline: Array<{ id: string; title: string }>;
    words: number;
  }>();
  const handleNotesOutline = useCallback(
    (outline: Array<{ id: string; title: string }>, words: number) => {
      setEditedNotes({ pillId: activeId, outline, words });
    },
    [activeId],
  );
  const loadingLibrary = pillsQuery.isPending;
  const [createOpen, setCreateOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const libraryButton = useRef<HTMLButtonElement>(null);
  const closeLibrary = useRef<HTMLButtonElement>(null);
  const [overlay, setOverlay] = useState(false);
  useEffect(() => {
    if (!mobileOpen && !chatOpen) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Element))
        return;
      if (event.target.closest('.sidebar')) setMobileOpen(false);
      if (event.target.closest('#ask-panel')) setChatOpen(false);
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [mobileOpen, chatOpen]);
  useEffect(() => {
    const narrow = window.matchMedia('(width < 1280px)');
    const mobile = window.matchMedia('(max-width: 760px)');
    function update() {
      setOverlay(narrow.matches);
      if (!mobile.matches) setMobileOpen(false);
    }
    update();
    narrow.addEventListener('change', update);
    mobile.addEventListener('change', update);
    return () => {
      narrow.removeEventListener('change', update);
      mobile.removeEventListener('change', update);
    };
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    closeLibrary.current?.focus();
    const trigger = libraryButton.current;
    return () => {
      trigger?.focus({ preventScroll: true });
    };
  }, [mobileOpen]);
  useEffect(() => {
    if (!chatOpen) return;
    const trigger = askButton.current;
    return () => trigger?.focus({ preventScroll: true });
  }, [chatOpen]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fileLibraryOpen, setFileLibraryOpen] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [citation, setCitation] = useState<Citation | null>(null);
  const [visual, setVisual] = useState<VisualSpec | null>(null);
  const [readingSize, setReadingSize] = useState(17);
  const [readerBackground, setReaderBackground] = useState(() =>
    typeof document !== 'undefined'
      ? (document.documentElement.dataset.readerBackground ?? 'canvas')
      : 'canvas',
  );
  const pillQuery = usePill(activeId);
  const libraryError =
    pillQuery.error?.message ?? pillsQuery.error?.message ?? collectionsQuery.error?.message ?? '';
  const activePill = pillQuery.data ?? pills.find((pill) => pill.id === activeId);
  const outline =
    editedNotes?.pillId === activeId ? editedNotes.outline : (activePill?.artifact?.sections ?? []);
  const notify = toast.success;

  async function handleCreate(input: CreatePillInput) {
    await flushNotes();
    const pill = await mutations.create.mutateAsync(input);
    setActiveId(pill.id);
    router.push(`/pills/${pill.id}`);
    setMobileOpen(false);
    if (pill.error) toast.error(pill.error);
    else notify('Study Pill created. Your sources are being processed.');
  }

  async function handleExport() {
    if (!activePill) return;
    try {
      await flushNotes();
      const blob = activePill.isDemo
        ? demoMarkdown(activePill)
        : await mutations.exportPack.mutateAsync(activePill.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = activePill.isDemo
        ? 'photosynthesis-notes.md'
        : `${slug(activePill.title)}.zip`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(activePill.isDemo ? 'Demo notes downloaded as Markdown.' : 'Study pack downloaded.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'The export could not be prepared.');
    }
  }

  async function handleRetry() {
    if (!activePill || activePill.isDemo) return;
    try {
      await flushNotes();
      const updated = await mutations.retry.mutateAsync(activePill.id);
      if (updated.error) toast.error(updated.error);
      else notify('Generation queued again.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Generation could not be retried.');
    }
  }

  async function handleStop() {
    if (!activePill?.generationInterrupted) return;
    try {
      await mutations.stop.mutateAsync(activePill.id);
      notify('Generation stopped.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Generation could not be stopped.');
    }
  }

  async function handleSaveMetadata(changes: {
    title: string;
    description: string | null;
    tags: string[];
  }) {
    if (!activePill) return;
    if (activePill.isDemo) {
      setPills((current) =>
        current.map((pill) =>
          pill.id === activePill.id
            ? {
                ...pill,
                title: changes.title,
                description: changes.description ?? undefined,
                tags: changes.tags,
              }
            : pill,
        ),
      );
      notify('Study Pill details updated in this example.');
      return;
    }
    const updated = await mutations.update.mutateAsync({ id: activePill.id, changes });
    setPills((current) => current.map((pill) => (pill.id === updated.id ? updated : pill)));
    notify('Study Pill details saved.');
  }

  async function handleMovePills(ids: string[], collectionId: string | null) {
    const updated = await mutations.move.mutateAsync({ ids, collectionId });
    const byId = new Map(updated.map((pill) => [pill.id, pill]));
    setPills((current) => current.map((pill) => byId.get(pill.id) ?? pill));
    notify(
      collectionId ? 'Study Pills moved to collection.' : 'Study Pills removed from collection.',
    );
  }

  async function handleDeleteCollection(id: string) {
    await mutations.removeCollection.mutateAsync(id);
    setCollections((current) => current.filter((collection) => collection.id !== id));
    setPills((current) =>
      current.map((pill) =>
        pill.collectionId === id ? { ...pill, collectionId: undefined } : pill,
      ),
    );
    notify('Collection deleted. Its Study Pills remain in your library.');
  }

  function chooseReaderBackground(value: string) {
    setReaderBackground(value);
    saveAppearance('readerBackground', value);
  }

  function selectPill(id: string) {
    void flushNotes()
      .then(() => {
        setActiveId(id);
        setMobileOpen(false);
        router.push(`/pills/${id}`);
      })
      .catch(() => toast.error('Save your notes before switching Study Pills.'));
  }

  if (!activePill && (loadingLibrary || pillQuery.isPending)) {
    return (
      <main
        className="empty-shell relative flex items-center justify-center min-h-dvh bg-canvas [padding:100px_40px] [&_>_.brand]:absolute [&_>_.brand]:top-[32px] [&_>_.brand]:left-[40px] [&_>_div:last-of-type]:w-[min(600px,_100%)] [&_>_div:last-of-type]:items-center [&_>_div:last-of-type]:pb-[0] [&_>_div:last-of-type]:text-center [&_h1]:text-[40px] [&_h1]:font-semibold [&_h1]:max-w-[none] [&_h1]:leading-[1.18] [&_>_div:last-of-type_>_p]:max-w-[52ch] [&_>_div:last-of-type_>_p]:[margin-inline:auto] [&_>_div:last-of-type_>_svg]:bg-accent-soft [&_>_div:last-of-type_>_svg]:rounded-[14px] [&_>_div:last-of-type_>_svg]:p-4.5 [&_>_div:last-of-type_>_svg]:[box-sizing:content-box] [&_>_div:last-of-type_>_svg]:mb-3 [&_.inline-error]:mt-6 [&_.inline-error]:max-w-[48ch] max-[761px]:[padding:100px_24px] max-[761px]:[&_>_.brand]:top-[24px] max-[761px]:[&_>_.brand]:left-[24px] max-[761px]:[&_h1]:text-[34px] loading-shell"
        aria-busy="true"
      >
        <Brand href="/" />
        <div>
          <PillIcon size={38} weight="duotone" />
          <h1>Opening your study space</h1>
          <p>Checking for Study Pills and their latest generation status.</p>
          <div className="document-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </div>
      </main>
    );
  }

  if (!activePill) {
    const hasPills = pills.length > 0;
    return (
      <main className="empty-shell relative flex items-center justify-center min-h-dvh bg-canvas [padding:100px_40px] [&_>_.brand]:absolute [&_>_.brand]:top-[32px] [&_>_.brand]:left-[40px] [&_>_div:last-of-type]:w-[min(600px,_100%)] [&_>_div:last-of-type]:items-center [&_>_div:last-of-type]:pb-[0] [&_>_div:last-of-type]:text-center [&_h1]:text-[40px] [&_h1]:font-semibold [&_h1]:max-w-[none] [&_h1]:leading-[1.18] [&_>_div:last-of-type_>_p]:max-w-[52ch] [&_>_div:last-of-type_>_p]:[margin-inline:auto] [&_>_div:last-of-type_>_svg]:bg-accent-soft [&_>_div:last-of-type_>_svg]:rounded-[14px] [&_>_div:last-of-type_>_svg]:p-4.5 [&_>_div:last-of-type_>_svg]:[box-sizing:content-box] [&_>_div:last-of-type_>_svg]:mb-3 [&_.inline-error]:mt-6 [&_.inline-error]:max-w-[48ch] max-[761px]:[padding:100px_24px] max-[761px]:[&_>_.brand]:top-[24px] max-[761px]:[&_>_.brand]:left-[24px] max-[761px]:[&_h1]:text-[34px]">
        <Brand href="/" />
        <div>
          <PillIcon size={38} weight="duotone" />
          <h1>{hasPills ? 'Study Pill not found' : 'Start with one lesson'}</h1>
          <p>
            {hasPills
              ? 'This Study Pill is no longer in your library. Return home to choose another one.'
              : 'Add a recording, document, image, video, YouTube link, or website page. Noteesta will keep every answer tied to your sources.'}
          </p>
          <div className="empty-actions flex flex-wrap justify-center gap-3 items-center mt-4 [&_.primary-button]:mt-[0]">
            <Link
              href="/"
              className="secondary-button min-h-[42px] rounded-[10px] whitespace-nowrap font-semibold"
            >
              View your library
            </Link>
            {!hasPills ? (
              <button
                type="button"
                className="primary-button min-h-[42px] rounded-[10px] whitespace-nowrap font-semibold shadow-none"
                onClick={() => setCreateOpen(true)}
              >
                <PlusIcon size={18} /> New Study Pill
              </button>
            ) : null}
            {!hasPills && (
              <Link href="/app" className="secondary-button">
                See example
              </Link>
            )}
          </div>
          {libraryError ? <p className="inline-error">{libraryError}</p> : null}
        </div>
        <CreatePillDialog
          key={`create-${createOpen ? 'open' : 'closed'}`}
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreate={handleCreate}
        />
      </main>
    );
  }

  return (
    <div className={`app-shell ${focusMode ? 'focus-mode' : ''} ${chatOpen ? 'chat-open' : ''}`}>
      <a className="skip-link" href="#study-document" inert={mobileOpen || (overlay && chatOpen)}>
        Skip to notes
      </a>
      <aside
        className={
          mobileOpen
            ? 'sidebar [padding:28px_16px_20px] mobile-open'
            : 'sidebar [padding:28px_16px_20px]'
        }
        aria-label="Study Pill library"
        inert={overlay && chatOpen}
      >
        <div className="sidebar-head">
          <Brand href="/" />
          <button
            type="button"
            className="mobile-close icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
            ref={closeLibrary}
            onClick={() => setMobileOpen(false)}
            aria-label="Close library"
          >
            <XIcon size={19} />
          </button>
        </div>
        <button
          type="button"
          className="primary-button new-pill"
          onClick={() => setCreateOpen(true)}
        >
          <PlusIcon size={18} weight="bold" /> New Study Pill
        </button>
        <div className="library-list">
          <CollectionNavigation
            pills={pills}
            collections={collections}
            activeId={activePill?.id ?? ''}
            onSelect={selectPill}
            onCollectionCreated={(collection) =>
              setCollections((current) => [
                ...current.filter((item) => item.id !== collection.id),
                collection,
              ])
            }
            onCollectionUpdated={(updated) =>
              setCollections((current) =>
                current.map((collection) => (collection.id === updated.id ? updated : collection)),
              )
            }
            onCollectionDeleted={handleDeleteCollection}
            onMove={handleMovePills}
          />
          {loadingLibrary ? <LibrarySkeleton /> : null}
        </div>
        <div className="sidebar-footer [&_strong]:font-semibold">
          <span className="avatar" aria-hidden="true">
            <BooksIcon size={18} weight="duotone" />
          </span>
          <div>
            <strong>Your study space</strong>
            <small>Private by default</small>
          </div>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          tabIndex={-1}
          aria-label="Close library"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <main
        className="workspace"
        id="study-document"
        inert={mobileOpen || (overlay && chatOpen)}
        tabIndex={-1}
        style={{ '--reading-size': `${readingSize}px` } as React.CSSProperties}
      >
        <header className="topbar">
          <div className="topbar-leading">
            <button
              type="button"
              className="mobile-menu icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
              onClick={() => setMobileOpen(true)}
              aria-label="Open library"
              ref={libraryButton}
            >
              <ListIcon size={20} />
            </button>
            <p>
              <Link href="/">My Study Pills</Link>
              <b>/</b>
              <span className="breadcrumb-current">{activePill.subject}</span>
            </p>
          </div>
          <div className="topbar-actions">
            <UserMenu />
            <ThemePicker />
            <button
              type="button"
              className="quiet-button file-library-trigger"
              aria-label="Source library"
              onClick={() => setFileLibraryOpen(true)}
            >
              <FolderOpenIcon size={18} /> <span>Source library</span>
            </button>
            <button
              type="button"
              className="quiet-button focus-toggle"
              onClick={() => setFocusMode((value) => !value)}
              aria-pressed={focusMode}
              aria-label={focusMode ? 'Exit focus' : 'Focus mode'}
            >
              <SidebarSimpleIcon size={18} /> <span>{focusMode ? 'Exit focus' : 'Focus mode'}</span>
            </button>
            <ControlTip label="Reading settings">
              <button
                type="button"
                className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
                onClick={() => setSettingsOpen(true)}
                aria-label="Reading settings"
              >
                <GearSixIcon size={19} />
              </button>
            </ControlTip>
            <button
              type="button"
              className="secondary-button min-h-[42px] rounded-[10px] whitespace-nowrap font-semibold export-button"
              onClick={handleExport}
              disabled={activePill.status !== 'ready'}
            >
              <DownloadSimpleIcon size={18} /> Export
            </button>
          </div>
        </header>

        {activePill?.effectiveGeneration &&
        activePill.effectiveGeneration.provider !== activePill.generation.provider ? (
          <p className="connection-note" role="status">
            This Pill used Ollama because no personal key was saved for its selected provider.{' '}
            <Link href="/settings">Manage API keys</Link>
          </p>
        ) : null}
        {libraryError ? (
          <div className="connection-note" role="status">
            {libraryError}
          </div>
        ) : null}
        {activePill.status === 'ready' && activePill.error ? (
          <p className="connection-note" role="status">
            Regeneration stopped: {activePill.error}. Your previous notes are still available.
          </p>
        ) : null}
        {activePill.status === 'queued' || activePill.status === 'processing' ? (
          <ProcessingView
            pill={activePill}
            onStop={handleStop}
            onRestart={handleRetry}
            recoveryPending={mutations.stop.isPending || mutations.retry.isPending}
          />
        ) : activePill.status === 'failed' ? (
          <FailedView pill={activePill} onRetry={handleRetry} pending={mutations.retry.isPending} />
        ) : activePill.artifact ? (
          <div className="document-layout">
            <article className="document-column">
              <div className="document-meta">
                <span>{activePill.subject}</span>
                <span>
                  {Math.max(
                    3,
                    Math.round(
                      (editedNotes?.pillId === activeId
                        ? editedNotes.words
                        : activePill.artifact.sections.reduce(
                            (count, section) => count + section.markdown.split(/\s+/).length,
                            0,
                          )) / 210,
                    ),
                  )}{' '}
                  min read
                </span>
                {activePill.isDemo ? <span>Demo lesson</span> : null}
              </div>
              <PillMetadataEditor
                key={`metadata-${activePill.id}`}
                title={activePill.title}
                description={activePill.description}
                tags={activePill.tags}
                onSave={handleSaveMetadata}
              />
              <div className="source-strip" aria-label="Sources in this Study Pill">
                {activePill.sources.map((source) => (
                  <div key={source.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setCitation({
                          sourceId: source.id,
                          sourceName: source.name,
                          locator: source.detail,
                          excerpt:
                            source.error ??
                            source.excerpt ??
                            'This source is ready for grounded retrieval.',
                        })
                      }
                    >
                      <SourceIcon kind={source.kind} size={16} />
                      <span>{source.name}</span>
                    </button>
                    {source.kind === 'website' ? (
                      <>
                        <p className="mt-1 text-xs text-muted max-w-xs break-words">
                          {source.detail}
                          {source.fetchedAt
                            ? ` · Imported ${new Date(source.fetchedAt).toLocaleDateString()}`
                            : ''}
                        </p>
                        {source.status === 'failed' ? (
                          <p className="mt-1 max-w-xs text-xs leading-relaxed" role="status">
                            Skipped page: {source.error ?? 'This page could not be read.'}
                          </p>
                        ) : null}
                      </>
                    ) : null}
                    {source.kind === 'youtube' && source.captionTrackKind === 'ASR' ? (
                      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
                        YouTube generated these captions automatically. Some words or details may be
                        inaccurate.
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
              <StudyMaterials
                key={`materials-${activePill.id}`}
                artifact={activePill.artifact}
                pillId={activePill.id}
                isDemo={Boolean(activePill.isDemo)}
                selectedMaterials={activePill.selectedMaterials}
                onCitation={setCitation}
                onVisual={setVisual}
                onOutline={handleNotesOutline}
                outline={outline}
              />
              <footer className="pill-footer">
                <span>Ready to study</span>
                {typeof activePill.processingDurationSeconds === 'number' ? (
                  <span>
                    Processing time · {formatDuration(activePill.processingDurationSeconds)}
                  </span>
                ) : null}
                {!activePill.isDemo ? (
                  <button
                    type="button"
                    className="quiet-button"
                    disabled={activePill.sources.some(
                      (source) =>
                        source.kind !== 'youtube' &&
                        source.kind !== 'website' &&
                        source.originalAvailable === false,
                    )}
                    title={
                      activePill.sources.some(
                        (source) =>
                          source.kind !== 'youtube' &&
                          source.kind !== 'website' &&
                          source.originalAvailable === false,
                      )
                        ? 'The original source was removed, so this Pill cannot be regenerated.'
                        : undefined
                    }
                    onClick={() => setRegenerateOpen(true)}
                  >
                    Regenerate Pill
                  </button>
                ) : null}
              </footer>
            </article>
            <SectionTrail sections={outline} />
          </div>
        ) : null}
      </main>

      {overlay && chatOpen ? (
        <button
          type="button"
          className="ask-backdrop"
          aria-label="Dismiss Ask panel"
          tabIndex={-1}
          onClick={() => setChatOpen(false)}
        />
      ) : null}
      <button
        type="button"
        className="chat-trigger"
        ref={askButton}
        aria-controls="ask-panel"
        aria-expanded={chatOpen}
        inert={mobileOpen}
        onClick={() => setChatOpen(true)}
        aria-label="Ask this Study Pill"
      >
        <ChatCircleDotsIcon size={21} weight="fill" />
        <span>Ask this Pill</span>
      </button>

      <CreatePillDialog
        key={`create-${createOpen ? 'open' : 'closed'}`}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />
      <CitationDialog
        citation={citation}
        source={activePill.sources.find((source) => source.id === citation?.sourceId)}
        onClose={() => setCitation(null)}
      />
      <VisualDialog visual={visual} onClose={() => setVisual(null)} />
      <ReadingSettingsDialog
        open={settingsOpen}
        readingSize={readingSize}
        readerBackground={readerBackground}
        onSize={setReadingSize}
        onBackground={chooseReaderBackground}
        onClose={() => setSettingsOpen(false)}
      />
      <FileLibraryDialog
        key={`library-${fileLibraryOpen ? 'open' : 'closed'}`}
        open={fileLibraryOpen}
        onClose={() => setFileLibraryOpen(false)}
      />
      <AlertDialog.Root open={regenerateOpen} onOpenChange={setRegenerateOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="dialog-overlay" />
          <AlertDialog.Content className="radix-dialog-content">
            <AlertDialog.Title className="radix-dialog-title">
              Regenerate this Study Pill?
            </AlertDialog.Title>
            <AlertDialog.Description className="radix-dialog-description">
              Noteesta will process the sources again and create a new notes version. Your note
              history stays available; practice questions will be replaced. This can take a few
              minutes. Website pages use saved text; previously unsuccessful pages are fetched
              again.
            </AlertDialog.Description>
            <div className="dialog-actions">
              <AlertDialog.Cancel asChild>
                <button type="button" className="secondary-button">
                  Cancel
                </button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <button type="button" className="primary-button" onClick={() => void handleRetry()}>
                  Regenerate
                </button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <ChatPanel
        key={`chat-${activePill.id}`}
        open={chatOpen}
        pill={activePill}
        onClose={() => setChatOpen(false)}
        onCitation={setCitation}
      />
    </div>
  );
}

function SectionTrail({ sections }: { sections: Array<{ id: string; title: string }> }) {
  const [current, setCurrent] = useState('');
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      if (!nav.current?.offsetWidth) return;
      const nodes = document.querySelectorAll<HTMLElement>(
        '.document-column .note-section, .document-column .reading-content section[id]',
      );
      let id = nodes[0]?.id ?? '';
      const atEnd =
        window.scrollY > 0 &&
        Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
      for (const node of nodes) {
        const top = node.getBoundingClientRect().top;
        if (atEnd && node.matches(':target') && top >= 150 && top < window.innerHeight) {
          id = node.id;
          break;
        }
        if (!atEnd && top > Math.max(180, window.innerHeight * 0.4)) break;
        id = node.id;
      }
      setCurrent(id);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(schedule);
    if (nav.current) observer.observe(nav.current);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('hashchange', schedule);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('hashchange', schedule);
    };
  }, [sections]);
  return (
    <nav ref={nav} className="section-trail" aria-label="On this page">
      <span>On this page</span>
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-current={section.id === current ? 'location' : undefined}
        >
          <BookmarkSimpleIcon
            size={16}
            weight={section.id === current ? 'fill' : 'regular'}
            aria-hidden="true"
          />
          {section.title}
        </a>
      ))}
    </nav>
  );
}

function FailedView({
  pill,
  onRetry,
  pending,
}: {
  pill: StudyPill;
  onRetry: () => void;
  pending: boolean;
}) {
  return (
    <section className="failed-view">
      <h1>Generation stopped</h1>
      <strong>{pill.title}</strong>
      <p>{pill.error ?? 'A source could not be processed. Your uploads are still available.'}</p>
      {pill.sources
        .filter((source) => source.kind === 'website' && source.error)
        .map((source) => (
          <p key={source.id}>
            {source.name}: {source.error}
          </p>
        ))}
      <button type="button" className="primary-button" onClick={onRetry} disabled={pending}>
        {pending ? 'Retrying…' : 'Retry generation'}
      </button>
    </section>
  );
}

function LibrarySkeleton() {
  return (
    <div className="library-skeleton" aria-label="Loading library">
      <i />
      <i />
      <i />
    </div>
  );
}

function CitationDialog({
  citation,
  source,
  onClose,
}: {
  citation: Citation | null;
  source?: Source;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(citation), onClose);
  return (
    <dialog
      ref={ref}
      className="dialog border-0 [box-shadow:var(--shadow)] rounded-2xl citation-dialog"
      aria-labelledby="citation-title"
    >
      {citation ? (
        <>
          <div className="dialog-header">
            <div>
              <p className="dialog-kicker">
                <QuotesIcon weight="fill" size={20} /> Source reference
              </p>
              <h2 id="citation-title">{citation.sourceName}</h2>
            </div>
            <button
              type="button"
              className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
              onClick={onClose}
              aria-label="Close"
            >
              <XIcon size={19} />
            </button>
          </div>
          <div className="dialog-body">
            <span className="source-locator">{citation.locator}</span>
            <blockquote>{citation.excerpt}</blockquote>
            {source?.websiteUrl ? (
              <p className="mt-3 break-all">
                <a
                  className="text-accent underline"
                  href={source.websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open website page
                </a>
                {source.fetchedAt ? (
                  <span className="block mt-2 text-xs text-muted">
                    Imported {new Date(source.fetchedAt).toLocaleDateString()}. This excerpt uses
                    the saved page text.
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </dialog>
  );
}

function VisualDialog({ visual, onClose }: { visual: VisualSpec | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(visual), onClose);
  return (
    <dialog
      ref={ref}
      className="dialog border-0 [box-shadow:var(--shadow)] rounded-2xl visual-dialog"
      aria-labelledby="visual-title"
    >
      {visual ? <VisualDialogContent key={visual.id} visual={visual} onClose={onClose} /> : null}
    </dialog>
  );
}

function VisualDialogContent({ visual, onClose }: { visual: VisualSpec; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  return (
    <>
      <div className="dialog-header">
        <div>
          <p className="dialog-kicker">Source-grounded visual</p>
          <h2 id="visual-title">{visual.title}</h2>
        </div>
        <button
          type="button"
          className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
          onClick={onClose}
          aria-label="Close"
        >
          <XIcon size={19} />
        </button>
      </div>
      <div className="visual-preview">
        <div className="visual-zoom" style={{ transform: `scale(${zoom})` }}>
          <VisualCanvas visual={visual} />
        </div>
      </div>
      <div className="dialog-footer visual-controls">
        <p>{Math.round(zoom * 100)}%</p>
        <div>
          <button
            type="button"
            className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
            onClick={() => setZoom((value) => Math.max(0.75, value - 0.25))}
            aria-label="Zoom out"
          >
            <MagnifyingGlassMinusIcon />
          </button>
          <button
            type="button"
            className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
            onClick={() => setZoom((value) => Math.min(2, value + 0.25))}
            aria-label="Zoom in"
          >
            <MagnifyingGlassPlusIcon />
          </button>
        </div>
      </div>
    </>
  );
}

function ChatPanel({
  open,
  pill,
  onClose,
  onCitation,
}: {
  open: boolean;
  pill: StudyPill;
  onClose: () => void;
  onCitation: (citation: Citation) => void;
}) {
  const [question, setQuestion] = useState('');
  const { user } = useSession();
  const mutations = useWorkspaceMutations();
  const chatStorageKey = `noteesta:v2:chat:${user?.id}:${pill.id}`;
  const serializedTurns = useSyncExternalStore(
    useCallback((callback) => subscribeToChat(chatStorageKey, callback), [chatStorageKey]),
    useCallback(() => readChatSnapshot(chatStorageKey), [chatStorageKey]),
    () => '[]',
  );
  const savedTurns = useMemo(() => parseChatTurns(serializedTurns), [serializedTurns]);
  const [sessionTurns, setSessionTurns] = useState<typeof savedTurns>();
  const storageError = sessionTurns !== undefined;
  const turns = sessionTurns ?? savedTurns;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const log = transcript.current;
    if (!open || !log) return;
    const latest = log.querySelectorAll<HTMLElement>('.chat-response,.chat-loading');
    const turn = latest[latest.length - 1];
    log.scrollTo({
      top: error ? log.scrollHeight : (turn?.offsetTop ?? 0),
      behavior: reduce ? 'instant' : 'smooth',
    });
  }, [open, loading, reduce, turns, error]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  function saveTurns(nextTurns: ChatTurn[]) {
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(nextTurns));
      setSessionTurns(undefined);
      window.dispatchEvent(new Event(`noteesta-chat-change:${chatStorageKey}`));
      setError('');
    } catch {
      setSessionTurns(nextTurns);
      setError('');
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || !question.trim()) return;
    const submittedQuestion = question.trim();
    setQuestion('');
    setPendingQuestion(submittedQuestion);
    setLoading(true);
    setError('');
    try {
      const result = pill.isDemo
        ? {
            answer:
              'ATP and NADPH carry energy from the light reactions to the Calvin cycle. The Calvin cycle uses them while fixing carbon dioxide into G3P.',
            citations: pill.artifact?.sections[1]?.citations ?? [],
            grounded: true,
          }
        : await mutations.chat.mutateAsync({ id: pill.id, question: submittedQuestion });
      saveTurns([
        ...turns,
        { id: `${Date.now()}-${turns.length}`, question: submittedQuestion, answer: result },
      ]);
    } catch (cause) {
      setQuestion((draft) => draft || submittedQuestion);
      setError(cause instanceof Error ? cause.message : 'The question could not be answered.');
    } finally {
      setPendingQuestion('');
      setLoading(false);
    }
  }

  return (
    <aside
      id="ask-panel"
      className={open ? 'chat-panel open' : 'chat-panel'}
      aria-hidden={!open}
      inert={open ? undefined : true}
      aria-label="Ask this Study Pill"
    >
      <div className="chat-header">
        <div>
          <h2>Ask this Pill</h2>
          <span>{storageError ? 'Session only' : 'Based on your sources'}</span>
        </div>
        <div className="flex flex-none items-center gap-1.5">
          {turns.length ? (
            <button
              type="button"
              className="icon-button"
              disabled={loading}
              onClick={() => {
                saveTurns([]);
                inputRef.current?.focus();
              }}
              aria-label="Clear chat history"
              title="Clear chat history"
            >
              <TrashIcon size={15} />
            </button>
          ) : null}
          <button
            type="button"
            className="icon-button min-w-[36px] min-h-[36px] rounded-[9px]"
            onClick={onClose}
            aria-label="Close chat"
          >
            <XIcon />
          </button>
        </div>
      </div>
      <div
        className="chat-body"
        ref={transcript}
        role="log"
        aria-label="Chat history"
        aria-live="polite"
        aria-relevant="additions"
      >
        {!turns.length && !loading ? (
          <div className="chat-intro">
            <BooksIcon size={34} weight="duotone" />
            <strong>{pill.title}</strong>
            <p>Ask about these notes. Open a reference in the answer to check the source.</p>
            <div className="chat-suggestions">
              {[
                'Explain the main ideas simply',
                'What should I remember?',
                'How do these concepts connect?',
              ].map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  onClick={() => {
                    setQuestion(suggestion);
                    inputRef.current?.focus();
                  }}
                >
                  {suggestion}
                  <ArrowUpRightIcon aria-hidden="true" size={17} />
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {turns.map((turn) => (
          <div key={turn.id ?? `${turn.question}-${turn.answer.answer}`} className="chat-response">
            <p className="chat-question">{turn.question}</p>
            <div className="chat-answer">
              <p>{turn.answer.answer}</p>
              {turn.answer.effectiveGeneration?.provider === 'ollama' &&
              pill.generation.provider !== 'ollama' ? (
                <p className="text-xs text-muted">
                  Answered with Ollama because the selected provider has no personal key.
                </p>
              ) : null}
              <div>
                {turn.answer.citations.map((item) => (
                  <button
                    type="button"
                    key={`${item.sourceId}-${item.locator}-${item.excerpt}`}
                    onClick={() => onCitation(item)}
                  >
                    {item.sourceName}, {item.locator}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
        {loading ? (
          <div className="chat-loading" role="status">
            <p className="chat-question">{pendingQuestion}</p>
            <span>Finding the answer in your sources</span>
            <div className="document-skeleton">
              <i />
              <i />
              <i />
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <label htmlFor="chat-question" className="sr-only">
          Question about {pill.title}
        </label>
        <textarea
          ref={inputRef}
          id="chat-question"
          aria-describedby="chat-keyboard-hint"
          rows={2}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="What would you like to understand?"
        />
        <p id="chat-keyboard-hint" className="m-0 text-xs text-muted">
          Enter to send · Shift + Enter for a new line
        </p>
        <button
          type="submit"
          className="primary-button min-h-[42px] rounded-[10px] whitespace-nowrap font-semibold shadow-none"
          disabled={loading || !question.trim()}
        >
          <PaperPlaneTiltIcon size={18} weight="fill" /> {loading ? 'Sending…' : 'Ask'}
        </button>
      </form>
    </aside>
  );
}

function useDialog(
  ref: React.RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open, ref]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose, ref]);
}

function demoMarkdown(pill: StudyPill) {
  const lines = [`# ${pill.title}`, '', `> Demo lesson generated from fixture sources.`, ''];
  for (const section of pill.artifact?.sections ?? []) {
    lines.push(`## ${section.title}`, '', section.markdown, '');
  }
  lines.push('## Sources', '');
  pill.sources.forEach((source, index) =>
    lines.push(`${index + 1}. ${source.name}, ${source.detail}`),
  );
  return new Blob([lines.join('\n')], { type: 'text/markdown' });
}

function subscribeToChat(key: string, onChange: () => void) {
  const eventName = `noteesta-chat-change:${key}`;
  window.addEventListener('storage', onChange);
  window.addEventListener(eventName, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(eventName, onChange);
  };
}

function readChatSnapshot(key: string) {
  try {
    return localStorage.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

type ChatTurn = { id?: string; question: string; answer: ChatAnswer };
function parseChatTurns(serialized: string): ChatTurn[] {
  try {
    const value: unknown = JSON.parse(serialized);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (turn): turn is ChatTurn =>
        typeof turn?.question === 'string' &&
        typeof turn?.answer?.answer === 'string' &&
        Array.isArray(turn?.answer?.citations),
    );
  } catch {
    return [];
  }
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}
