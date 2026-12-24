import { useRef } from 'react';
import { CircleCheck, LoaderCircle, Paperclip, X } from 'lucide-react';
import { formatBytes } from '../../services/uploads';
import { FileIcon } from './FileIcon';
import type { AttachmentDraft, DraftItem } from './useAttachmentDraft';

interface Props {
  draft: AttachmentDraft;
  id: string;
  label?: string;
}

/** File picker: preview (image/video), name and size before upload; a progress bar per file on submit */
export function AttachmentPicker({ draft, id, label = 'Files' }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { config, items, errors } = draft;
  // If the service is disabled and there are no existing files, nothing is shown
  if (!draft.enabled && items.length === 0) return null;

  const accept = config ? Object.keys(config.extensions).map((e) => `.${e}`).join(',') : undefined;
  const hintId = `${id}-hint`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-sm font-medium" id={`${id}-label`}>
          {label} <span className="font-normal text-muted">(optional)</span>
        </span>
        {draft.enabled && (
          <>
            <input
              ref={inputRef}
              id={id}
              type="file"
              multiple
              accept={accept}
              className="sr-only"
              aria-describedby={hintId}
              onChange={(e) => {
                draft.add(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={!draft.canAdd || draft.busy}
              onClick={() => inputRef.current?.click()}
              aria-describedby={hintId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Paperclip className="w-4 h-4" aria-hidden /> Add file
            </button>
          </>
        )}
      </div>

      {config && draft.enabled && (
        <p id={hintId} className="text-xs text-muted">
          Up to {config.maxFiles} files · images (jpg, png) up to {formatBytes(config.limits.image)}, documents (pdf, Word, PowerPoint) up to{' '}
          {formatBytes(config.limits.raw)}, video (mp4, mov) up to {formatBytes(config.limits.video)} · {formatBytes(config.bytesPerUser)} for all your files
          together
        </p>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <ul className="space-y-1.5" aria-labelledby={`${id}-label`}>
          {items.map((item) => (
            <PickerRow key={item.key} item={item} disabled={draft.busy} onRemove={() => draft.remove(item.key)} onCancel={draft.cancel} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PickerRow({ item, disabled, onRemove, onCancel }: { item: DraftItem; disabled: boolean; onRemove: () => void; onCancel: () => void }) {
  const uploading = item.source === 'new' && item.state === 'uploading';
  const name = item.source === 'existing' ? item.attachment.name : item.file.name;
  const size = item.source === 'existing' ? item.attachment.size : item.file.size;
  const kind = item.source === 'existing' ? item.attachment.kind : item.kind;
  const preview = item.source === 'existing' ? (kind === 'image' ? item.attachment.url : null) : item.previewUrl;

  return (
    <li className={`flex items-center gap-3 rounded-lg border bg-surface px-2.5 py-2 ${item.source === 'new' && item.state === 'error' ? 'border-danger/40' : 'border-line'}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2">
        {preview && kind === 'image' ? (
          <img src={preview} alt="" className="h-full w-full object-cover" />
        ) : preview && kind === 'video' ? (
          <video src={preview} muted preload="metadata" className="h-full w-full object-cover" aria-hidden />
        ) : (
          <FileIcon name={name} kind={kind} />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" title={name}>{name}</span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <span className="nums whitespace-nowrap">{formatBytes(size)}</span>
          {item.source === 'existing' && <span>· attached</span>}
          {item.source === 'new' && item.state === 'ready' && <span>· will upload on submit</span>}
          {item.source === 'new' && item.state === 'done' && (
            <span className="inline-flex items-center gap-1 text-primary-ink"><CircleCheck className="w-3.5 h-3.5" aria-hidden /> uploaded</span>
          )}
        </span>
        {item.source === 'new' && item.state === 'uploading' && (
          <span className="mt-1 flex items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={`Uploading ${name}`}
              aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
              <span className="block h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${item.progress}%` }} />
            </span>
            <span className="nums inline-flex items-center gap-1 text-xs text-muted">
              <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden /> {item.progress}%
            </span>
          </span>
        )}
        {item.source === 'new' && item.state === 'error' && <span className="mt-0.5 block text-xs text-danger-ink">{item.error}</span>}
      </span>

      {/* For a file being uploaded the X cancels the upload; other files cannot be removed until the upload finishes */}
      <button type="button" onClick={uploading ? onCancel : onRemove} disabled={disabled && !uploading}
        aria-label={uploading ? `Cancel upload of "${name}"` : `Remove "${name}"`} title={uploading ? 'Cancel upload' : undefined}
        className="rounded-lg p-1.5 text-muted hover:bg-danger-soft hover:text-danger-ink disabled:opacity-50">
        <X className="w-4 h-4" aria-hidden />
      </button>
    </li>
  );
}
