import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';

/** After this long, say so: on an older computer one answer can take a minute or more. */
const SLOW_AFTER_MS = 15000;

export default function TypingIndicator() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex items-end gap-3" role="status" aria-live="polite">
      <div
        aria-hidden="true"
        className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-light"
      >
        <MessageCircle className="h-4 w-4 text-primary" />
      </div>
      <div className="rounded-2xl rounded-bl-md bg-bg-secondary px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex gap-1" aria-hidden="true">
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                className="h-2 w-2 animate-bounce rounded-full bg-text-muted motion-reduce:animate-none"
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </span>
          <span className="text-sm text-text-secondary">Martha is thinking…</span>
        </div>
        {slow && (
          <p className="mt-1 text-xs text-text-muted">
            This can take a minute on this computer. Please wait.
          </p>
        )}
      </div>
    </div>
  );
}
