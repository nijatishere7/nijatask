import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTHS, formatLocalDate, formatShortDate } from '../../utils/datetime';
import { iconButtonClass, labelClass } from '../../components/ui';

// 24-hour time: hour and minute are picked separately, no AM/PM. 59 = end of day (23:59)
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = ['00', '15', '30', '45', '59'];
// Hour/minute buttons: the selected one is green, like the selected day in the calendar
const timeButton = 'nums h-8 rounded-lg text-sm transition-colors cursor-pointer';
const timeOn = 'bg-primary text-on-primary font-semibold';
const timeOff = 'text-ink bg-surface-2/60 hover:bg-surface-2';
const WEEK_HEAD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

interface Props {
  id: string;
  label: string;
  /** Local time without a time zone: "2026-12-11T23:59" */
  value: string;
  onChange: (value: string) => void;
  /** Earliest selectable day ("YYYY-MM-DD") */
  minDate?: string;
}

/** Deadline: a single field that opens a calendar and 24-hour time panel when pressed */
export function DeadlineField({ id, label, value, onChange, minDate }: Props) {
  const today = ymd(new Date());
  const [date, time = '23:59'] = value.split('T');
  const [open, setOpen] = useState(false);
  // If there is little room below (e.g. a form pinned to the bottom of the screen) the panel opens upward
  const [up, setUp] = useState(false);
  // Two steps: first the day, then hour and minute as soon as a day is picked
  const [step, setStep] = useState<'date' | 'time'>('date');
  // The day navigated with the keyboard; the displayed month follows it
  const [cursor, setCursor] = useState(date || today);
  const boxRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = `${id}-panel`;

  const [hour, minute] = time.split(':');
  // If an older task's minute is not in the list (e.g. 14:10), show it too
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();
  const set = (d: string, t = time) => onChange(`${d}T${t}`);
  const isOff = (d: string) => !!minDate && d < minDate;
  const pick = (d: string) => {
    set(d);
    setCursor(d);
    setStep('time');
  };
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Make the whole panel visible on open (html's scroll-padding-top accounts for the header)
  useEffect(() => {
    if (open) document.getElementById(panelId)?.scrollIntoView({ block: 'nearest' });
  }, [open, panelId]);

  // Clicking outside or pressing Escape closes the panel
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Focus: the arrow-navigated day on the date step, the selected hour on the time step
  useEffect(() => {
    if (!open) return;
    if (step === 'date') gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
    else timeRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  }, [open, cursor, step]);

  const toggle = () => {
    if (!open) {
      setCursor(date || today);
      setStep('date');
      const r = triggerRef.current!.getBoundingClientRect();
      // Space above is measured from below the sticky header, otherwise the panel would slide behind it
      const headerBottom = Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
      const below = window.innerHeight - r.bottom;
      setUp(below < 400 && r.top - headerBottom > below);
    }
    setOpen((o) => !o);
  };

  const onGridKey = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(cursor, step);
    if (!isOff(next)) setCursor(next);
  };

  const view = parse(cursor);
  const year = view.getFullYear();
  const month = view.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // the week starts on Monday
  const days = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => ymd(new Date(year, month, i + 1)));
  const shiftMonth = (n: number) => {
    const first = ymd(new Date(year, month + n, 1));
    setCursor(minDate && first < minDate ? minDate : first);
  };
  const prevBlocked = !!minDate && ymd(new Date(year, month, 0)) < minDate;

  const quick = [
    { label: 'Today', d: today },
    { label: 'Tomorrow', d: addDays(today, 1) },
    { label: 'In 1 week', d: addDays(today, 7) },
  ];

  return (
    <div>
      <span id={`${id}-label`} className={labelClass}>{label}</span>
      <div ref={boxRef} className="relative">
        <button ref={triggerRef} id={id} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId}
          aria-labelledby={`${id}-label ${id}`} onClick={toggle}
          className={`w-full min-w-0 flex items-center gap-2 px-3 py-2.5 rounded-lg bg-surface border text-sm text-left cursor-pointer transition-colors hover:border-primary-ink ${open ? 'border-primary-ink' : 'border-line-strong'
            }`}>
          <CalendarDays className="w-4 h-4 shrink-0 text-primary-ink" aria-hidden />
          <span className={`nums min-w-0 whitespace-nowrap tracking-tight ${date ? 'text-ink' : 'text-muted'}`}>{date ? formatShortDate(date) : 'Pick a date'}</span>
          <span className="ml-auto flex items-center gap-2 shrink-0">
            <span className="nums font-semibold text-ink border-l border-divider pl-2.5">{time}</span>
            <ChevronDown className={`w-4 h-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </span>
        </button>

        {open && (
          <div id={panelId} role="dialog" aria-label={`${label}: date and time`}
            className={`absolute left-0 right-0 sm:right-auto sm:w-80 ${up ? 'bottom-full mb-2' : 'top-full mt-2'} z-30 p-3 bg-surface border border-line rounded-xl shadow-[0_16px_40px_-12px_rgb(0_0_0/0.3)]`}>
            {step === 'date' ? (
              <>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {quick.map((q) => (
                    <button key={q.label} type="button" disabled={isOff(q.d)} aria-pressed={date === q.d} onClick={() => pick(q.d)}
                      className={`px-2.5 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${date === q.d ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line-strong text-ink hover:bg-surface-2'
                        }`}>
                      {q.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between mb-1">
                  <button type="button" aria-label="Previous month" disabled={prevBlocked} onClick={() => shiftMonth(-1)} className={iconButtonClass}>
                    <ChevronLeft className="w-4 h-4" aria-hidden />
                  </button>
                  <span className="text-sm font-semibold first-letter:uppercase" aria-live="polite">{MONTHS[month]} {year}</span>
                  <button type="button" aria-label="Next month" onClick={() => shiftMonth(1)} className={iconButtonClass}>
                    <ChevronRight className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted mb-1" aria-hidden>
                  {WEEK_HEAD.map((w) => <span key={w} className="py-1">{w}</span>)}
                </div>
                <div ref={gridRef} role="group" aria-label="Days" onKeyDown={onGridKey} className="grid grid-cols-7 gap-0.5">
                  {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
                  {days.map((d) => {
                    const selected = d === date;
                    const off = isOff(d);
                    const isToday = d === today;
                    return (
                      <button key={d} type="button" data-day={d} disabled={off} tabIndex={d === cursor ? 0 : -1}
                        aria-label={formatLocalDate(d)} aria-pressed={selected} onClick={() => pick(d)}
                        className={`nums relative h-9 rounded-lg text-sm transition-colors ${selected ? 'bg-primary text-on-primary font-semibold'
                            : off ? 'text-muted/50 cursor-default'
                              : `${isToday ? 'font-semibold text-primary-ink' : 'text-ink'} hover:bg-surface-2 cursor-pointer`
                          }`}>
                        {Number(d.slice(8))}
                        {isToday && (
                          <span className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${selected ? 'bg-on-primary' : 'bg-primary'}`} aria-hidden />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div ref={timeRef}>
                <button type="button" onClick={() => setStep('date')}
                  className="-ml-1 mb-3 inline-flex max-w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-sm font-semibold text-ink hover:bg-surface-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4 shrink-0 text-muted" aria-hidden />
                  <span className="nums truncate">{formatLocalDate(date)}</span>
                  <span className="sr-only">: change the day</span>
                </button>

                <p id={`${id}-hour`} className="text-xs font-medium text-muted mb-1.5">Hour</p>
                <div role="group" aria-labelledby={`${id}-hour`} className="grid grid-cols-6 gap-1">
                  {HOURS.map((h) => (
                    <button key={h} type="button" aria-pressed={h === hour} onClick={() => set(date, `${h}:${minute}`)}
                      className={`${timeButton} ${h === hour ? timeOn : timeOff}`}>
                      {h}
                    </button>
                  ))}
                </div>
                <p id={`${id}-minute`} className="text-xs font-medium text-muted mt-3 mb-1.5">Minute</p>
                <div role="group" aria-labelledby={`${id}-minute`} className="grid grid-flow-col auto-cols-fr gap-1">
                  {minutes.map((m) => (
                    <button key={m} type="button" aria-pressed={m === minute} aria-label={`${m} minutes`}
                      onClick={() => set(date, `${hour}:${m}`)}
                      className={`${timeButton} ${m === minute ? timeOn : timeOff}`}>
                      :{m}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-divider">
                  <span className="nums text-sm font-semibold text-ink" aria-live="polite">{time}</span>
                  <button type="button" onClick={close}
                    className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-hover cursor-pointer">
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
