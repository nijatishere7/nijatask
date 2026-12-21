import { Lock, User as UserIcon, Users } from 'lucide-react';
import type { TaskType } from '../../types';

const BADGES: Record<TaskType, { label: string; Icon: typeof Lock }> = {
  group: { label: 'Group', Icon: Users },
  private: { label: 'Private', Icon: Lock },
  personal: { label: 'Personal', Icon: UserIcon },
};

/** Neutral so the type does not compete with the status: icon + text */
export function TypeBadge({ type }: { type: TaskType }) {
  const { label, Icon } = BADGES[type];
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
      <Icon className="w-3.5 h-3.5" aria-hidden /> {label}
    </span>
  );
}
