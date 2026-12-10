import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage, type EligibilityStatus } from '../lib/api';
import {
  CATEGORY_LABELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_TONE,
  deadlineLabel,
} from '../lib/format';
import { cn } from '../lib/cn';
import { useToast } from '../context/ToastContext';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';

interface SavedItem {
  id: string;
  slug: string;
  title: string;
  organizationName: string;
  category: string;
  applicationDeadline: string | null;
  remote: boolean;
  location: string | null;
  isSample: boolean;
  savedId: string;
  notes: string | null;
  folder: string;
  savedAt: string;
  eligibility: { status: EligibilityStatus; headline: string; summary: string } | null;
}

export default function Saved() {
  const [items, setItems] = useState<SavedItem[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<'saved' | 'deadline'>('deadline');
  const [folder, setFolder] = useState('');
  const [editing, setEditing] = useState<SavedItem | null>(null);
  const [notes, setNotes] = useState('');
  const [editFolder, setEditFolder] = useState('General');
  const [saveLoading, setSaveLoading] = useState(false);
  const [removing, setRemoving] = useState<SavedItem | null>(null);
  const [removeLoading, setRemoveLoading] = useState(false);
  const toast = useToast();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.list<SavedItem>(`/api/saved?sort=${sort}`);
      setItems(result.data);
      setFolders((result.meta.folders as string[]) ?? []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);

  const filtered = useMemo(
    () => (folder ? items.filter((item) => item.folder === folder) : items),
    [items, folder],
  );

  const openEditor = (item: SavedItem) => {
    setEditing(item);
    setNotes(item.notes ?? '');
    setEditFolder(item.folder);
  };

  const saveNotes = async () => {
    if (!editing) return;
    setSaveLoading(true);
    try {
      await api.patch(`/api/saved/${editing.savedId}`, { notes, folder: editFolder || 'General' });
      setItems((current) =>
        current.map((item) =>
          item.savedId === editing.savedId
            ? { ...item, notes: notes || null, folder: editFolder || 'General' }
            : item,
        ),
      );
      setEditing(null);
      toast.success('Saved item updated');
      void load();
    } catch (err) {
      toast.error('Could not save notes', errorMessage(err));
    } finally {
      setSaveLoading(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setRemoveLoading(true);
    try {
      await api.delete(`/api/saved/${removing.savedId}`);
      setItems((current) => current.filter((item) => item.savedId !== removing.savedId));
      setRemoving(null);
      toast.info('Removed from saved');
    } catch (err) {
      toast.error('Could not remove', errorMessage(err));
    } finally {
      setRemoveLoading(false);
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Saved opportunities</h1>
          <p className="mt-1 text-[13px] text-slate-400">
            {items.length} saved · keep notes and folders beside each deadline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="folder-filter">
            Filter by folder
          </label>
          <Select
            id="folder-filter"
            className="w-auto"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          >
            <option value="">All folders</option>
            {folders.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <label className="sr-only" htmlFor="saved-sort">
            Sort saved opportunities
          </label>
          <Select
            id="saved-sort"
            className="w-auto"
            value={sort}
            onChange={(event) => setSort(event.target.value as 'saved' | 'deadline')}
          >
            <option value="deadline">Sort by deadline</option>
            <option value="saved">Sort by recently saved</option>
          </Select>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={18} />}
          title={folder ? `Nothing in “${folder}”` : 'Nothing saved yet'}
          description="Save opportunities from the explorer to keep their deadlines, eligibility result and your own notes in one place."
          action={
            <Link to="/app/explore" className="btn-primary text-[12px]">
              Explore opportunities
            </Link>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const deadline = deadlineLabel(item.applicationDeadline);
            const tone = item.eligibility ? ELIGIBILITY_TONE[item.eligibility.status] : null;
            return (
              <article key={item.savedId} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{CATEGORY_LABELS[item.category] ?? item.category}</Badge>
                      {tone && item.eligibility && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                            tone.badge,
                          )}
                        >
                          <span className={cn('h-1.5 w-1.5 rounded-full', tone.dot)} />
                          {ELIGIBILITY_LABELS[item.eligibility.status]}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-[11px] text-slate-500">
                        <FolderOpen size={11} /> {item.folder}
                      </span>
                      {item.isSample && <Badge tone="info">Sample</Badge>}
                    </div>
                    <h2 className="mt-2 text-[14px] font-semibold text-slate-100">
                      <Link to={`/app/opportunities/${item.slug}`} className="hover:text-accent-200">
                        {item.title}
                      </Link>
                    </h2>
                    <p className="mt-0.5 text-[12px] text-slate-500">{item.organizationName}</p>
                    {item.notes && (
                      <p className="mt-2 rounded-lg border border-white/[0.06] bg-ink-900/50 px-2.5 py-2 text-[12px] leading-relaxed text-slate-400">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <p
                      className={cn(
                        'text-[12px] font-medium',
                        deadline.tone === 'urgent'
                          ? 'text-danger'
                          : deadline.tone === 'soon'
                            ? 'text-warning'
                            : 'text-slate-400',
                      )}
                    >
                      {deadline.text}
                    </p>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => openEditor(item)}>
                        <Pencil size={12} /> Notes
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(item)}>
                        <Trash2 size={12} />
                        <span className="sr-only">Remove {item.title}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Notes and folder"
        description={editing?.title}
        footer={
          <>
            <Button onClick={() => setEditing(null)} disabled={saveLoading}>
              Cancel
            </Button>
            <Button variant="primary" onClick={saveNotes} loading={saveLoading}>
              Save
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Folder" htmlFor="saved-folder" hint="Group applications by programme, country or priority.">
            <Input
              id="saved-folder"
              value={editFolder}
              onChange={(event) => setEditFolder(event.target.value)}
              placeholder="General"
            />
          </Field>
          <Field label="Your notes" htmlFor="saved-notes" hint="Private to your account.">
            <Textarea
              id="saved-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Need a reference letter from Prof. Rao; transcript already downloaded."
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title="Remove from saved?"
        description={removing ? `“${removing.title}” will be removed from your saved list. Your notes will be deleted.` : ''}
        confirmLabel="Remove"
        danger
        loading={removeLoading}
      />
    </div>
  );
}
