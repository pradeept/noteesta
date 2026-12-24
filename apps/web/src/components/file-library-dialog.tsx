'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLibrary, useWorkspaceMutations } from '@/lib/queries';
import { AlertDialog, Dialog } from 'radix-ui';
import {
  ArrowSquareOutIcon,
  DownloadSimpleIcon,
  MagnifyingGlassIcon,
  LinkIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { LibraryEntry } from '@/lib/types';
import { SourceIcon } from '@/components/source-icon';

export function FileLibraryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const query = useLibrary(open);
  const mutations = useWorkspaceMutations();
  const entries = query.data ?? [];
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const results = term
    ? entries.filter(
        (entry) =>
          entry.name.toLowerCase().includes(term) ||
          entry.pills.some((pill) => pill.title.toLowerCase().includes(term)),
      )
    : entries;
  const loading = open && query.isPending;
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<LibraryEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const deleteButton = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setError('');
    try {
      await mutations.removeOriginal.mutateAsync(deleting.sourceId);
      toast.success('Original file deleted.');
      setDeleting(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The file could not be deleted.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(value) => !value && onClose()}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="radix-dialog-content file-library-dialog"
            onOpenAutoFocus={() => {
              opener.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          >
            <div className="file-library-heading">
              <div>
                <Dialog.Title className="radix-dialog-title">Source library</Dialog.Title>
                <Dialog.Description className="radix-dialog-description">
                  Find the originals and links attached to your Study Pills.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  ref={closeButton}
                  type="button"
                  className="icon-button"
                  aria-label="Close source library"
                >
                  <XIcon />
                </button>
              </Dialog.Close>
            </div>
            {entries.length ? (
              <div className="library-search">
                <MagnifyingGlassIcon aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Source name or Study Pill"
                  aria-label="Search sources"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            ) : null}
            <div className="file-library-list" aria-busy={loading}>
              {loading ? <p className="library-empty">Loading your sources…</p> : null}
              {!loading && !error && !query.error && entries.length === 0 ? (
                <p className="library-empty">
                  Files, YouTube links, and website pages will appear here when you add them to a
                  Study Pill.
                </p>
              ) : null}
              {term && entries.length && !results.length ? (
                <p role="status" className="library-empty">
                  No matching sources.
                </p>
              ) : null}
              {results.map((entry) => (
                <article className="file-library-entry" key={entry.sourceId}>
                  <span className="file-library-icon">
                    <SourceIcon kind={entry.kind} size={18} />
                  </span>
                  <div className="file-library-details">
                    <strong>{entry.name}</strong>
                    <small>{entry.detail}</small>
                    {entry.fetchedAt ? (
                      <small>Imported {new Date(entry.fetchedAt).toLocaleDateString()}</small>
                    ) : null}
                    {entry.error ? (
                      <small className="text-danger">Skipped: {entry.error}</small>
                    ) : null}
                    <div className="file-pill-links">
                      {entry.pills.map((pill) => (
                        <span key={pill.id}>{pill.title}</span>
                      ))}
                    </div>
                  </div>
                  <div className="file-library-actions">
                    {(entry.kind === 'youtube' && entry.youtubeUrl) ||
                    (entry.kind === 'website' && entry.websiteUrl) ? (
                      <a
                        href={entry.websiteUrl ?? entry.youtubeUrl ?? undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="icon-button"
                        aria-label={`Open ${entry.name}${entry.kind === 'youtube' ? ' on YouTube' : ' on website'}`}
                      >
                        <LinkIcon size={17} />
                        <ArrowSquareOutIcon size={12} />
                      </a>
                    ) : entry.kind === 'website' ? (
                      <span className="file-unavailable">Website link</span>
                    ) : entry.originalAvailable ? (
                      <button
                        type="button"
                        disabled={mutations.download.isPending}
                        onClick={() => {
                          void mutations.download
                            .mutateAsync(entry.sourceId)
                            .then((url) => {
                              const anchor = document.createElement('a');
                              anchor.href = url;
                              anchor.rel = 'noreferrer';
                              anchor.click();
                            })
                            .catch((cause: unknown) =>
                              toast.error(
                                cause instanceof Error ? cause.message : 'Download unavailable.',
                              ),
                            );
                        }}
                        className="icon-button"
                        aria-label={`Download ${entry.name}`}
                      >
                        <DownloadSimpleIcon size={17} />
                      </button>
                    ) : (
                      <span className="file-unavailable">Original removed</span>
                    )}
                    {entry.kind !== 'youtube' &&
                    entry.kind !== 'website' &&
                    entry.originalAvailable ? (
                      <button
                        type="button"
                        className="icon-button danger-icon"
                        aria-label={`Delete ${entry.name}`}
                        onClick={(event) => {
                          deleteButton.current = event.currentTarget;
                          setError('');
                          setDeleting(entry);
                        }}
                      >
                        <TrashIcon size={17} />
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
            {query.error ? (
              <p className="form-error" role="alert">
                {query.error.message}
              </p>
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <AlertDialog.Root
        open={Boolean(deleting)}
        onOpenChange={(value) => !value && setDeleting(null)}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="dialog-overlay" />
          <AlertDialog.Content
            className="radix-dialog-content file-delete-confirm"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (deleteButton.current?.isConnected) deleteButton.current.focus();
              else closeButton.current?.focus();
            }}
          >
            <AlertDialog.Title className="radix-dialog-title">
              Delete the original file?
            </AlertDialog.Title>
            <AlertDialog.Description className="radix-dialog-description">
              This removes {deleting?.name} from storage. Generated notes and citations will stay,
              but the original will no longer be available.
            </AlertDialog.Description>
            <p className="affected-pills-label">Used by</p>
            <ul className="affected-pills">
              {deleting?.pills.map((pill) => (
                <li key={pill.id}>{pill.title}</li>
              ))}
            </ul>
            <div className="dialog-actions">
              <AlertDialog.Cancel asChild>
                <button type="button" className="secondary-button" disabled={busy}>
                  Keep file
                </button>
              </AlertDialog.Cancel>
              <button
                type="button"
                className="danger-button"
                onClick={() => void confirmDelete()}
                disabled={busy}
              >
                {busy ? 'Deleting…' : 'Delete original'}
              </button>
            </div>
            {error || query.error ? (
              <p className="form-error" role="alert">
                {error || query.error?.message}
              </p>
            ) : null}
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
