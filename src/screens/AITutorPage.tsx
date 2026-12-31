import { useState, useCallback, useEffect, useMemo } from 'react';
import { MessageCircle, RotateCcw, Volume2, VolumeX, ClipboardCheck } from 'lucide-react';
import { useNavigate } from '../lib/router';
import ChatContainer from '../components/ai-tutor/ChatContainer';
import ChatInput from '../components/ai-tutor/ChatInput';
import { useChatStore, WELCOME_MESSAGE_ID } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { askMartha, askStudentTutor, getStudent } from '../lib/tauri/commands';
import teacher from '../assets/auth-teacher.webp';
import { speak, stopSpeaking } from '../lib/tts/marthaVoice';

/** How many earlier messages are sent with each question. Small models slow down on long histories. */
const HISTORY_LIMIT = 8;

const SUBJECTS = ['Mathematics', 'English', 'Science', 'Social Studies', 'Art'];
const LEVELS = ['Nursery 1', 'Nursery 2', 'Nursery 3', 'Pry 1', 'Pry 2', 'Pry 3', 'Pry 4', 'Pry 5', 'Pry 6', 'JSS1', 'JSS2', 'JSS3', 'SS1', 'SS2', 'SS3'];

const TEACHER_STARTERS = [
  'Explain fractions in a simple way for Pry 5',
  'Give me a short quiz on photosynthesis',
  'Ideas to help a shy student speak up in class',
  'Write a 5-minute starter activity for algebra',
];
const STUDENT_STARTERS = [
  'Explain fractions to me simply',
  'Help me understand photosynthesis',
  'Quiz me on grammar',
  'How do I write a good essay?',
];

const selectClass =
  'h-8 rounded-lg border border-border bg-white px-2 text-[13px] text-text-primary focus:border-primary-dark focus:outline-none focus:ring-2 focus:ring-primary-dark/15';

export default function AITutorPage() {
  const { messages, isTyping, addMessage, setTyping, currentSubject, currentTopic, setContext, clearMessages } =
    useChatStore();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [level, setLevel] = useState('');
  const [readAloud, setReadAloud] = useState(false);
  /** The reply while it is still being written. */
  const [partial, setPartial] = useState('');

  const isStudent = user?.role === 'student';
  const thread = useMemo(() => messages.filter((m) => m.id !== WELCOME_MESSAGE_ID), [messages]);

  // A student's class is known; a teacher picks one (or leaves it open).
  useEffect(() => {
    if (!user?.student_id) return;
    let cancelled = false;
    getStudent(user.student_id)
      .then((s) => { if (!cancelled) setLevel(s.class_level); })
      .catch(() => { /* leave the level unset */ });
    return () => { cancelled = true; };
  }, [user?.student_id]);

  // Never leave Martha talking after the page is closed or read-aloud is switched off.
  useEffect(() => {
    if (!readAloud) void stopSpeaking();
    return () => { void stopSpeaking(); };
  }, [readAloud]);

  const handleSend = useCallback(
    async (content: string) => {
      const earlier = useChatStore
        .getState()
        .messages.filter((m) => m.id !== WELCOME_MESSAGE_ID)
        .slice(-HISTORY_LIMIT)
        .map((m): [string, string] => [m.role, m.content]);

      addMessage('user', content);
      setTyping(true);
      try {
        const question = {
          messages: [...earlier, ['user', content] as [string, string]],
          subject: currentSubject || 'General',
          classLevel: level || 'any class level',
        };
        const reply = isStudent
          ? await askStudentTutor({ ...question, topic: currentTopic || 'General questions' })
          : await askMartha(question, (piece) => setPartial((text) => text + piece));
        addMessage('assistant', reply);
        if (readAloud) void speak(reply.replace(/[*#_`]/g, ''));
      } catch (err) {
        const detail = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
        addMessage(
          'assistant',
          `Sorry, I couldn't answer just now.${detail ? `\n\n${detail}` : ''}\n\nPlease try again in a moment.`
        );
      } finally {
        setPartial('');
        setTyping(false);
      }
    },
    [addMessage, setTyping, currentSubject, currentTopic, level, readAloud, isStudent]
  );

  const starters = isStudent ? STUDENT_STARTERS : TEACHER_STARTERS;
  const quizPath = isStudent ? '/student/quizzes' : '/quiz';

  const emptyState = (
    <div className="my-auto flex flex-col items-center py-8 text-center">
      <img src={teacher.src} alt="" className="h-14 w-14 rounded-xl object-cover object-[60%_30%]" />
      <h2 className="mt-4 text-lg font-semibold text-text-primary">Hi, I&apos;m Martha</h2>
      <p className="mt-1 max-w-sm text-[13px] text-text-secondary">
        {isStudent
          ? 'Ask me about any topic and I will explain it step by step.'
          : 'Ask me anything about your lessons, from explaining a topic to planning an activity.'}
      </p>
      <div className="mt-5 grid w-full max-w-lg gap-2 sm:grid-cols-2">
        {starters.map((text) => (
          <button
            key={text}
            onClick={() => void handleSend(text)}
            className="rounded-lg border border-border bg-white px-3 py-2.5 text-left text-[13px] text-text-primary transition-colors hover:border-primary hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-dark"
          >
            {text}
          </button>
        ))}
      </div>
      <button
        onClick={() => navigate(quizPath)}
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
      >
        <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
        Prefer a ready-made quiz? Go to {isStudent ? 'Quizzes' : 'Class Quiz'}
      </button>
    </div>
  );

  return (
    <div className={isStudent ? 'h-[calc(100dvh-3.5rem)] p-4 sm:p-6 lg:h-dvh' : ''}>
      <div
        className={`flex min-h-[420px] flex-col overflow-hidden rounded-xl bg-white shadow-card ${
          isStudent ? 'h-full' : 'h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-1.5rem)]'
        }`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-light" aria-hidden="true">
              <MessageCircle className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight text-text-primary">Ask Martha</h1>
              <p className="text-[11px] text-text-muted">Your AI teaching assistant</p>
            </div>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <select
              aria-label="Subject"
              value={currentSubject ?? ''}
              onChange={(e) => setContext(e.target.value || null, null)}
              className={`${selectClass} min-w-0 flex-1 sm:flex-none`}
            >
              <option value="">Any subject</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            {isStudent ? (
              level && (
                <span className="shrink-0 rounded-lg bg-bg-secondary px-3 py-2 text-sm font-medium text-text-secondary">
                  {level}
                </span>
              )
            ) : (
              <select
                aria-label="Class level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className={`${selectClass} min-w-0 flex-1 sm:flex-none`}
              >
                <option value="">Any class</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            )}

            <button
              onClick={() => setReadAloud((on) => !on)}
              aria-pressed={readAloud}
              aria-label={readAloud ? 'Turn read aloud off' : 'Turn read aloud on'}
              title={readAloud ? 'Read aloud is on' : 'Read aloud is off'}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-dark ${
                readAloud
                  ? 'border-primary-dark bg-primary-dark text-white'
                  : 'border-border bg-white text-text-secondary hover:bg-bg-secondary'
              }`}
            >
              {readAloud ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              onClick={clearMessages}
              disabled={isTyping || thread.length === 0}
              aria-label="New chat"
              title="New chat"
              className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        </div>

        <ChatContainer
          messages={partial ? [...thread, { id: 'writing', role: 'assistant', content: partial, timestamp: 0 }] : thread}
          isTyping={isTyping && !partial}
          empty={emptyState}
        />
        <ChatInput onSend={handleSend} disabled={isTyping} />
      </div>
    </div>
  );
}
