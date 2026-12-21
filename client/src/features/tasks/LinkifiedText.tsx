const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

/** Makes http(s) links in the text clickable (other text is left as is and escaped by React) */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-ink underline underline-offset-2 decoration-primary-ink/40 break-all hover:decoration-primary-ink"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
