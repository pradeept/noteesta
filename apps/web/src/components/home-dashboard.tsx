'use client';

import { useState } from 'react';
import { Popover } from 'radix-ui';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSession } from '@/components/app-providers';
import { UserMenu } from '@/components/user-menu';
import {
  usePills,
  useCollections,
  useLibrary,
  useModels,
  useAISettings,
  useWorkspaceMutations,
  keys,
} from '@/lib/queries';
import { updateAISettings } from '@/lib/api';
import { sessionEpoch } from '@/lib/session';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRightIcon,
  BookOpenTextIcon,
  FolderPlusIcon,
  BookmarkSimpleIcon,
  MagnifyingGlassIcon,
  FilesIcon,
  FolderIcon,
  FolderOpenIcon,
  PlusIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { Brand } from '@/components/brand';
import { CollectionList, MoveMenu } from '@/components/collection-navigation';
import { CreatePillDialog } from '@/components/create-pill-dialog';
import { FileLibraryDialog } from '@/components/file-library-dialog';
import { ThemePicker } from '@/components/appearance-controls';
import { SourceIcon } from '@/components/source-icon';
import { providerLabels, providerOrder, tierLabels } from '@/lib/ai-providers';
import type { AISettings, CreatePillInput, StudyPill } from '@/lib/types';

export function HomeDashboard() {
  const router = useRouter();
  const { user } = useSession();
  const client = useQueryClient();
  const pillsQuery = usePills();
  const collectionsQuery = useCollections();
  const libraryQuery = useLibrary();
  const modelsQuery = useModels();
  const settingsQuery = useAISettings();
  const mutations = useWorkspaceMutations();
  const pills = pillsQuery.data ?? [];
  const collections = collectionsQuery.data ?? [];
  const sources = libraryQuery.data ?? [];
  const loading = pillsQuery.isPending;
  const error = pillsQuery.error?.message ?? collectionsQuery.error?.message ?? '';
  const sourceError = libraryQuery.error?.message ?? '';
  const generationOptions = modelsQuery.data ?? [];
  const [savingGeneration, setSavingGeneration] = useState(false);
  const [saveGenerationError, setSaveGenerationError] = useState('');
  const generationError =
    saveGenerationError || modelsQuery.error?.message || settingsQuery.error?.message || '';
  const ollamaConnectionError = generationOptions.find(
    (option) => !option.available && option.reason?.startsWith('Noteesta can’t reach Ollama.'),
  )?.reason;
  const generationAlert = [ollamaConnectionError, generationError].filter(Boolean).join(' ');
  const savedGeneration = settingsQuery.data?.defaultGeneration;
  const preferred = generationOptions.find(
    (option) =>
      option.provider === savedGeneration?.provider && option.model === savedGeneration?.model,
  );
  const defaultOption = preferred?.available ? preferred : generationOptions[0];
  const generationValue = defaultOption ? `${defaultOption.provider}:${defaultOption.model}` : '';
  const [createOpen, setCreateOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [expandedCollection, setExpandedCollection] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  async function chooseGeneration(value: string) {
    const option = generationOptions.find((item) => `${item.provider}:${item.model}` === value);
    if (!option?.available || !user || savingGeneration) return;
    const epoch = sessionEpoch();
    const queryKey = [...keys.root(user.id), 'ai-settings'];
    setSavingGeneration(true);
    setSaveGenerationError('');
    try {
      const selection = await updateAISettings({ provider: option.provider, model: option.model });
      if (epoch !== sessionEpoch()) return;
      // An older settings read must not overwrite the newly saved preference.
      await client.cancelQueries({ queryKey });
      if (epoch !== sessionEpoch()) return;
      client.setQueryData<AISettings>(queryKey, (current) =>
        current ? { ...current, defaultGeneration: selection } : current,
      );
      await client.invalidateQueries({ queryKey });
    } catch (failure) {
      if (epoch === sessionEpoch())
        setSaveGenerationError(
          `Could not save your model. ${failure instanceof Error ? failure.message : 'Try again.'}`,
        );
    } finally {
      if (epoch === sessionEpoch()) setSavingGeneration(false);
    }
  }

  async function handleCreate(input: CreatePillInput) {
    if (savingGeneration) throw new Error('Wait for your model selection to finish saving.');
    if (!defaultOption?.available)
      throw new Error(defaultOption?.reason ?? 'Choose an available model.');
    const pill = await mutations.create.mutateAsync({
      ...input,
      generation: {
        provider: defaultOption.provider,
        model: defaultOption.model,
      },
    });
    if (pill.error) toast.error(pill.error);
    else toast.success('Study Pill created. Your sources are being processed.');
    setCreateOpen(false);
    router.push(`/pills/${pill.id}`);
  }

  const collectionNames = new Map(collections.map(({ id, name }) => [id, name]));
  const term = search.trim().toLowerCase();
  const displayPills = term
    ? pills.filter((pill) =>
        [pill.title, pill.subject, ...pill.tags].some((text) => text.toLowerCase().includes(term)),
      )
    : pills;
  const empty = !loading && !pillsQuery.error && !pills.length;
  const canCreate =
    defaultOption?.available &&
    !settingsQuery.isPending &&
    !settingsQuery.isError &&
    !savingGeneration;
  const processingCount = pills.filter(
    (pill) => !pill.generationInterrupted && ['queued', 'processing'].includes(pill.status),
  ).length;
  async function movePill(pill: StudyPill, collectionId: string | null) {
    if ((pill.collectionId ?? null) === collectionId) return;
    try {
      await mutations.move.mutateAsync({ ids: [pill.id], collectionId });
      toast.success(collectionId ? 'Study Pill moved.' : 'Study Pill removed from collection.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Study Pill could not be moved.');
    }
  }

  return (
    <div className="home-dashboard">
      <a className="skip-link" href="#dashboard-content">
        Skip to your library
      </a>
      <header className="home-header">
        <Brand href="/" />
        <div className="home-header-actions">
          <UserMenu />
          <ThemePicker />
          <button
            type="button"
            className="quiet-button"
            aria-label="Open source library"
            onClick={() => setLibraryOpen(true)}
          >
            <FolderOpenIcon size={18} /> <span>Source library</span>
          </button>
          <button
            type="button"
            className="primary-button"
            aria-label="New Study Pill"
            disabled={!canCreate}
            onClick={() => setCreateOpen(true)}
          >
            <PlusIcon size={17} weight="bold" /> <span>New Study Pill</span>
          </button>
        </div>
      </header>

      <main id="dashboard-content" className="home-content">
        <section className="home-welcome">
          <div>
            <h1>
              {empty ? (
                <>
                  What are you <em>studying?</em>
                </>
              ) : (
                <>
                  My <em>Study Pills</em>
                </>
              )}
            </h1>
            {empty ? <p>Start with a recording, slides or a page of notes.</p> : null}
            <div className="home-stats" aria-label="Your library at a glance">
              <span>
                <BookOpenTextIcon weight="duotone" />
                {loading ? '…' : pills.length} {pills.length === 1 ? 'Study Pill' : 'Study Pills'}
              </span>
              <span>
                <FolderIcon weight="duotone" />
                {collectionsQuery.isPending ? '…' : collections.length}{' '}
                {collections.length === 1 ? 'collection' : 'collections'}
              </span>
              <span>
                <FilesIcon weight="duotone" />
                {libraryQuery.isPending ? '…' : sources.length}{' '}
                {sources.length === 1 ? 'source' : 'sources'}
              </span>
            </div>
          </div>
          <div className="home-generation-control">
            <label htmlFor="home-generation-model">
              Generation model
              <select
                id="home-generation-model"
                value={generationValue}
                disabled={
                  !generationOptions.length ||
                  Boolean(ollamaConnectionError) ||
                  settingsQuery.isPending ||
                  settingsQuery.isError ||
                  savingGeneration
                }
                aria-describedby="home-generation-help"
                onChange={(event) => void chooseGeneration(event.target.value)}
              >
                {!generationOptions.length ? (
                  <option value="">
                    {modelsQuery.isPending ? 'Loading models…' : 'No models available'}
                  </option>
                ) : null}
                {providerOrder.map((provider) => (
                  <optgroup key={provider} label={providerLabels[provider]}>
                    {generationOptions
                      .filter((option) => option.provider === provider)
                      .map((option) => (
                        <option
                          key={`${option.provider}:${option.model}`}
                          value={`${option.provider}:${option.model}`}
                          disabled={!option.available}
                        >
                          {option.label}
                          {option.tier && option.tier !== 'local'
                            ? ` · ${tierLabels[option.tier]}`
                            : ''}
                          {option.available ? '' : ' · unavailable'}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <p id="home-generation-help" role={generationAlert ? 'alert' : 'status'}>
              {generationAlert ||
                (savingGeneration ? 'Saving your model…' : defaultOption?.reason) ||
                (!generationOptions.length && !modelsQuery.isPending
                  ? 'Check your model setup to create a Study Pill.'
                  : 'Automatically saved as your default for new Study Pills.')}
            </p>
            <Link href="/settings">Manage models and API keys</Link>
            {generationOptions.some((option) => !option.available) ? (
              <Popover.Root modal>
                <Popover.Trigger className="home-generation-availability">
                  Unavailable models
                </Popover.Trigger>
                <Popover.Portal>
                  <div className="dialog-overlay" aria-hidden="true" />
                </Popover.Portal>
                <Popover.Portal>
                  <Popover.Content
                    aria-label="Unavailable models"
                    className="home-unavailable-models"
                    align="start"
                    sideOffset={6}
                    collisionPadding={12}
                  >
                    <ul>
                      {generationOptions
                        .filter((option) => !option.available)
                        .map((option) => (
                          <li key={`${option.provider}:${option.model}`}>{option.label}</li>
                        ))}
                    </ul>
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            ) : null}
          </div>
        </section>

        {error ? (
          <p className="connection-note" role="alert">
            {error}
          </p>
        ) : null}

        <div className="home-grid">
          <section className="home-pills" aria-labelledby="home-pills-title">
            <div className="home-section-heading">
              <h2 id="home-pills-title">Your library</h2>
              {pills.length || search ? (
                <div className="library-search">
                  <MagnifyingGlassIcon aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search Study Pills"
                    placeholder="Title, subject or tag"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
              ) : null}
            </div>
            {processingCount ? (
              <p className="home-working" role="status">
                {processingCount} {processingCount === 1 ? 'Pill is' : 'Pills are'} being prepared.
              </p>
            ) : null}
            {loading ? (
              <p className="home-placeholder" role="status">
                Opening your library…
              </p>
            ) : null}
            {empty ? (
              <div className="home-placeholder">
                <BookOpenTextIcon size={48} weight="duotone" aria-hidden="true" />
                <h3>Your first Study Pill</h3>
                <p>
                  Combine files and links to make notes with citations, then choose how to practice.
                </p>
                {canCreate ||
                savingGeneration ||
                settingsQuery.isPending ||
                modelsQuery.isPending ? (
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={!canCreate}
                    onClick={() => setCreateOpen(true)}
                  >
                    Add your sources <ArrowRightIcon />
                  </button>
                ) : (
                  <Link href="/settings">Check model settings</Link>
                )}
              </div>
            ) : null}
            {!displayPills.length && term && pills.length ? (
              <p className="home-placeholder" role="status">
                No matching Study Pills.{' '}
                <button type="button" className="quiet-button" onClick={() => setSearch('')}>
                  Clear search
                </button>
              </p>
            ) : null}
            <div className="home-pill-list">
              {displayPills.map((pill) => {
                const collectionName = pill.collectionId
                  ? collectionNames.get(pill.collectionId)
                  : undefined;
                return (
                  <div className="home-pill-row" key={pill.id}>
                    <PillCard pill={pill} collectionName={collectionName} />
                    {collections.length && !pill.isDemo ? (
                      <MoveMenu collections={collections} onMove={(id) => movePill(pill, id)}>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={mutations.move.isPending}
                          title="Move to collection"
                          aria-label={`Move ${pill.title} to collection`}
                        >
                          <FolderPlusIcon size={20} />
                        </button>
                      </MoveMenu>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="home-side">
            <section className="home-panel" aria-labelledby="home-collections-title">
              <CollectionList
                pills={pills}
                collections={collections}
                expanded={expandedCollection}
                setExpanded={setExpandedCollection}
                heading={<h2 id="home-collections-title">Collections</h2>}
                onCollectionDeleted={async (id) => {
                  await mutations.removeCollection.mutateAsync(id);
                  toast.success('Collection deleted. Its Study Pills remain in your library.');
                }}
                renderPills={(contained) => (
                  <div id="library-pill-list" className="home-collection-pills">
                    {contained.length ? (
                      contained.map((pill) => (
                        <Link key={pill.id} href={`/pills/${pill.id}`}>
                          {pill.title}
                          <ArrowRightIcon size={15} />
                        </Link>
                      ))
                    ) : (
                      <p>Use the folder button beside a Study Pill to move it here.</p>
                    )}
                  </div>
                )}
              />
              {collectionsQuery.isPending ? (
                <p className="home-panel-empty">Loading collections…</p>
              ) : null}
              {!collectionsQuery.isPending && !collectionsQuery.error && !collections.length ? (
                <p className="home-panel-empty">
                  Create a collection to keep related Study Pills together.
                </p>
              ) : null}
            </section>

            <section className="home-panel" aria-labelledby="home-sources-title">
              <div className="home-section-heading">
                <h2 id="home-sources-title">Source library</h2>
                <FilesIcon size={21} weight="duotone" />
              </div>
              {sourceError ? <p className="home-panel-empty">{sourceError}</p> : null}
              {libraryQuery.isPending ? <p className="home-panel-empty">Loading sources…</p> : null}
              {!libraryQuery.isPending && !sourceError && !sources.length ? (
                <p className="home-panel-empty">
                  Files, YouTube links, and website pages attached to your Study Pills will appear
                  here.
                </p>
              ) : null}
              {sources.slice(0, 4).map((source) => (
                <div className="home-source" key={source.sourceId}>
                  <SourceIcon kind={source.kind} size={19} />
                  <div>
                    <strong>{source.name}</strong>
                    <small>{source.pills.map((pill) => pill.title).join(', ')}</small>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="home-panel-action"
                onClick={() => setLibraryOpen(true)}
              >
                Open source library <ArrowRightIcon size={15} />
              </button>
            </section>
          </div>
        </div>
      </main>
      <CreatePillDialog
        key={`home-create-${createOpen ? 'open' : 'closed'}`}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />
      <FileLibraryDialog
        key={`home-library-${libraryOpen ? 'open' : 'closed'}`}
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
      />
    </div>
  );
}

function PillCard({ pill, collectionName }: { pill: StudyPill; collectionName?: string }) {
  const working = pill.status === 'queued' || pill.status === 'processing';
  return (
    <Link href={`/pills/${pill.id}`} className="home-pill-card">
      <span className="home-pill-icon">
        <BookmarkSimpleIcon className="pill-bookmark" size={16} weight="fill" aria-hidden="true" />
        <BookOpenTextIcon size={24} weight="duotone" aria-hidden="true" />
      </span>
      <span className="home-pill-copy">
        <strong>{pill.title}</strong>
        <small>
          {pill.subject} · {pill.sources.length} {pill.sources.length === 1 ? 'source' : 'sources'}
          {collectionName ? ` · ${collectionName}` : ''}
        </small>
        {pill.description ? <span>{pill.description}</span> : null}
      </span>
      <span className={`home-status status-${pill.generationInterrupted ? 'failed' : pill.status}`}>
        {pill.status === 'failed' || pill.generationInterrupted ? (
          <WarningCircleIcon aria-hidden="true" />
        ) : null}
        {pill.generationInterrupted
          ? 'Interrupted'
          : pill.isDemo
            ? 'Example'
            : working
              ? `${pill.status} · ${pill.progress}%`
              : pill.status}
      </span>
      <ArrowRightIcon className="home-pill-arrow" size={18} />
    </Link>
  );
}
