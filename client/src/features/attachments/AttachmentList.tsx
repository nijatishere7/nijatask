import { Download } from 'lucide-react';
import { formatBytes } from '../../services/uploads';
import type { Attachment } from '../../types';
import { FileIcon } from './FileIcon';

/** Uploaded files: images as previews, videos are playable, documents are downloaded */
export function AttachmentList({ attachments, label }: { attachments?: Attachment[]; label: string }) {
  if (!attachments?.length) return null;
  const media = attachments.filter((a) => a.kind !== 'raw');
  const docs = attachments.filter((a) => a.kind === 'raw');

  return (
    <div className="space-y-2" role="group" aria-label={label}>
      {media.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {media.map((a) =>
            a.kind === 'image' ? (
              <figure key={a.publicId} className="w-36 overflow-hidden rounded-lg border border-line bg-surface-2">
                <a href={a.url} target="_blank" rel="noopener noreferrer" title={`${a.name} – open full size`}>
                  <img src={a.url} alt={a.name} loading="lazy" className="h-24 w-full object-cover" />
                </a>
                <Caption a={a} />
              </figure>
            ) : (
              <figure key={a.publicId} className="w-full max-w-md overflow-hidden rounded-lg border border-line bg-surface-2">
                <video src={a.url} controls preload="metadata" className="max-h-64 w-full bg-black" aria-label={a.name} />
                <Caption a={a} />
              </figure>
            )
          )}
        </div>
      )}

      {docs.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {docs.map((a) => (
            <li key={a.publicId}>
              <a href={a.downloadUrl} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:bg-surface-2"
                title={`${a.name} – download`}>
                <FileIcon name={a.name} kind={a.kind} className="w-4 h-4" />
                <span className="max-w-[14rem] truncate font-medium">{a.name}</span>
                <span className="nums text-xs text-muted">{formatBytes(a.size)}</span>
                <Download className="w-4 h-4 text-muted" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Caption({ a }: { a: Attachment }) {
  return (
    <figcaption className="flex items-center gap-1.5 px-2 py-1.5 text-xs">
      <span className="min-w-0 flex-1 truncate" title={a.name}>{a.name}</span>
      <a href={a.downloadUrl} aria-label={`Download ${a.name}`} title="Download" className="rounded p-0.5 text-muted hover:text-ink">
        <Download className="w-3.5 h-3.5" aria-hidden />
      </a>
    </figcaption>
  );
}
