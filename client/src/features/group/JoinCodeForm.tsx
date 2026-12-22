import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { joinPath } from '../../routes/paths';
import { inputClass, labelClass, secondaryButtonClass } from '../../components/ui';

/** Leads to the same page as an invite link: it shows whose group it is and asks before anything is sent */
export function JoinCodeForm({ label }: { label: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) navigate(joinPath(code));
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex-1 min-w-56">
        <label htmlFor="group-code" className={labelClass}>{label}</label>
        <input id="group-code" type="text" required maxLength={40} autoComplete="off" spellCheck={false}
          value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GRP-7KQ2-X9PA"
          autoCapitalize="characters" className={`${inputClass} font-mono tracking-wide`} />
      </div>
      <button type="submit" className={`max-sm:w-full ${secondaryButtonClass}`}>Continue</button>
    </form>
  );
}
