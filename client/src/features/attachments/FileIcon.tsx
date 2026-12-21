import { FileArchive, FileSpreadsheet, FileText, Film, Image, Presentation } from 'lucide-react';
import { extOf } from '../../services/uploads';
import type { FileKind } from '../../types';

/** Icon matching the file kind (by extension for documents) */
export function FileIcon({ name, kind, className = 'w-5 h-5' }: { name: string; kind: FileKind; className?: string }) {
  const ext = extOf(name);
  const Icon =
    kind === 'image'
      ? Image
      : kind === 'video'
        ? Film
        : ext === 'zip'
          ? FileArchive
          : ext === 'xls' || ext === 'xlsx'
            ? FileSpreadsheet
            : ext === 'ppt' || ext === 'pptx'
              ? Presentation
              : FileText;
  return <Icon className={`${className} shrink-0 text-muted`} aria-hidden />;
}
