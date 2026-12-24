import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { hintClass, iconButtonClass, panelClass, primaryButtonClass, secondaryButtonClass } from '../../components/ui';
import { useInstallPrompt } from './useInstallPrompt';

const ShareMenuSteps = () => (
  <>
    Tap <Share aria-hidden className="inline size-4 align-[-0.15em]" /> Share, then Add to Home Screen.
  </>
);

/** Profile: how to install the app. Shown only where the browser can do it, and not in the installed app. */
export function InstallCard() {
  const { way, install } = useInstallPrompt();
  if (!way) return null;

  return (
    <section className={`p-5 sm:p-6 ${panelClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Download aria-hidden className="size-5 text-primary-ink" />
            Install the app
          </h2>
          {way === 'share-menu' && <p className="mt-1 text-sm font-medium"><ShareMenuSteps /></p>}
          <p className={`${hintClass} mt-1`}>Nijatask gets its own icon and opens in its own window, like any other app.</p>
        </div>
        {way === 'dialog' && (
          <button type="button" onClick={install} className={primaryButtonClass}>Install</button>
        )}
      </div>
    </section>
  );
}

/** Tasks page: the same offer in one row, until it is used or closed */
export function InstallHint({ onClose }: { onClose: () => void }) {
  const { way, install } = useInstallPrompt();
  // The row is above the task list. If the offer comes later, it waits for the next visit: the list must not move while it is being used
  const [atStart] = useState(way);
  if (!way || !atStart) return null;

  const start = async () => {
    await install();
    onClose(); // whatever the answer was, it is not asked again here
  };

  return (
    <section aria-label="Install the app" className={`flex items-center gap-3 py-2 pl-4 pr-2 text-sm ${panelClass}`}>
      <Download aria-hidden className="w-4 h-4 shrink-0 text-primary-ink" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Install the app</span>
        {way === 'share-menu' && <span className="block text-muted"><ShareMenuSteps /></span>}
      </p>
      {way === 'dialog' && (
        <button type="button" onClick={start} className={secondaryButtonClass}>Install</button>
      )}
      <button type="button" onClick={onClose} aria-label="Hide the install offer" title="Hide"
        className={`pointer-coarse:min-w-11 pointer-coarse:min-h-11 ${iconButtonClass}`}>
        <X className="w-4 h-4" aria-hidden />
      </button>
    </section>
  );
}
