import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { inputClass } from './ui';

/** Full-width select that lines up with the other fields: the browser's own arrow ignores the padding and sits at the edge */
export function Select(props: Omit<ComponentProps<'select'>, 'className'>) {
  return (
    <div className="relative">
      <select {...props} className={`${inputClass} appearance-none truncate pr-9`} />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden />
    </div>
  );
}
