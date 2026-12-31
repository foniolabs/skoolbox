import { MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { dropItalics } from '../../lib/docMarkdown';
import type { ChatMessage as ChatMessageType } from '../../stores/useChatStore';

interface ChatMessageProps {
  message: ChatMessageType;
}

/** **bold** inside a line. */
function inline(text: string): ReactNode[] {
  return dropItalics(text).split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    )
  );
}

/** Small models answer in light markdown: headings, bullets, numbered steps and bold. */
function formatContent(content: string) {
  return content.split('\n').map((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim() || /^\s*([-*_])\1{2,}$/.test(line)) return <div key={i} className="h-2" />;

    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      return (
        <p key={i} className="mt-1 font-semibold">
          {inline(heading[1])}
        </p>
      );
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      return (
        <div key={i} className="flex gap-2 pl-1">
          <span aria-hidden="true" className="text-primary">&#8226;</span>
          <span>{inline(bullet[1])}</span>
        </div>
      );
    }

    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (numbered) {
      return (
        <div key={i} className="flex gap-2 pl-1">
          <span className="min-w-[1.25rem] font-medium text-primary">{numbered[1]}.</span>
          <span>{inline(numbered[2])}</span>
        </div>
      );
    }

    return <p key={i}>{inline(line)}</p>;
  });
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex items-end gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div
          aria-hidden="true"
          className="mb-5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-light"
        >
          <MessageCircle className="h-4 w-4 text-primary" />
        </div>
      )}

      <div className={`flex max-w-[85%] flex-col sm:max-w-[75%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div
          className={`space-y-1 rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
            isUser
              ? 'rounded-br-md bg-primary text-white'
              : 'rounded-bl-md bg-bg-app text-text-primary'
          }`}
        >
          {formatContent(message.content)}
        </div>
        <p className="mt-1 px-1 text-[11px] text-text-muted">{formatTime(message.timestamp)}</p>
      </div>
    </div>
  );
}
