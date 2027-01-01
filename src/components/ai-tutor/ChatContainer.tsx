import { useEffect, useRef, type ReactNode } from 'react';
import ChatMessage from './ChatMessage';
import TypingIndicator from './TypingIndicator';
import type { ChatMessage as ChatMessageType } from '../../stores/useChatStore';

interface ChatContainerProps {
  messages: ChatMessageType[];
  isTyping: boolean;
  /** Shown instead of the thread while there are no messages yet. */
  empty?: ReactNode;
}

export default function ChatContainer({ messages, isTyping, empty }: ChatContainerProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isTyping]);

  const showEmpty = empty && messages.length === 0 && !isTyping;

  return (
    <div className="flex-1 overflow-y-auto bg-white" role="log" aria-label="Conversation with Martha" aria-live="polite">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6">
        {showEmpty ? (
          empty
        ) : (
          <div className="space-y-5">
            {messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))}
            {isTyping && <TypingIndicator />}
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
