import { create } from 'zustand';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

/** The greeting is shown but never sent to the AI as part of the conversation. */
export const WELCOME_MESSAGE_ID = 'welcome-msg';

const welcomeMessage = (): ChatMessage => ({
  id: WELCOME_MESSAGE_ID,
  role: 'assistant',
  content:
    "Hello! I'm Martha, your SkoolBox AI tutor. Ask me about any topic, pick a subject on the right to focus me, or tap a quick topic to start. What would you like to learn today?",
  timestamp: Date.now(),
});

interface ChatState {
  messages: ChatMessage[];
  isTyping: boolean;
  currentSubject: string | null;
  currentTopic: string | null;
  addMessage: (role: 'user' | 'assistant', content: string) => void;
  setTyping: (typing: boolean) => void;
  setContext: (subject: string | null, topic: string | null) => void;
  clearMessages: () => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [welcomeMessage()],

  isTyping: false,
  currentSubject: null,
  currentTopic: null,

  addMessage: (role, content) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          content,
          timestamp: Date.now(),
        },
      ],
    })),

  setTyping: (typing) => set({ isTyping: typing }),

  setContext: (subject, topic) =>
    set({ currentSubject: subject, currentTopic: topic }),

  clearMessages: () => set({ messages: [welcomeMessage()] }),
}));
