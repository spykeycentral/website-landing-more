import { useEffect, useRef, useState } from 'react';

type ChatRoleMode = 'advisor' | 'care' | 'search';

interface GroundingSource {
  title: string;
  uri: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
}

interface SpecialistChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeFinishName: string;
  activeSize: string;
  activePrice: number;
}

const STARTER_PROMPTS: Record<ChatRoleMode, string[]> = {
  advisor: [
    '750 ml vs 950 ml for day hikes?',
    'Which finish hides trail scuffs best?',
    'Does the 950 ml fit standard pack pockets?',
  ],
  care: [
    'How do I maximize 24h cold retention?',
    'How should I clean the dual-threaded chug lid?',
    'What does the lifetime warranty cover?',
  ],
  search: [
    'Current trail weather in Yosemite Valley for hiking',
    '18/8 stainless steel vs titanium water bottles',
    'High-altitude hydration guidelines for alpine hikes',
  ],
};

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function SpecialistChat({
  open,
  onOpenChange,
  activeFinishName,
  activeSize,
  activePrice,
}: SpecialistChatProps) {
  const [roleMode, setRoleMode] = useState<ChatRoleMode>('advisor');
  const [useSearch, setUseSearch] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 120);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectRole = (nextRole: ChatRoleMode) => {
    setRoleMode(nextRole);
    if (nextRole === 'search') {
      setUseSearch(true);
    }
  };

  const sendMessage = async (rawText: string, overrideHistory?: ChatMessage[]) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);

    const historySource = overrideHistory ?? messages;
    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const modelId = `m-${Date.now() + 1}`;
    const placeholderModel: ChatMessage = {
      id: modelId,
      role: 'model',
      text: '',
    };

    setMessages([...historySource, userMessage, placeholderModel]);
    setInput('');
    setIsStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          roleId: roleMode,
          useSearch: roleMode === 'search' || useSearch,
          history: historySource.map((m) => ({ role: m.role, text: m.text })),
          activeConfig: {
            finish: activeFinishName,
            size: activeSize,
            price: activePrice,
          },
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok && !contentType.includes('text/event-stream')) {
        const errData = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errData?.error || 'Unable to connect to the Material Gear Specialist.'
        );
      }

      if (!response.body) {
        throw new Error('No response stream received from server.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const event of events) {
          const line = event
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          const parsed = JSON.parse(jsonStr) as {
            text?: string;
            sources?: GroundingSource[];
            done?: boolean;
            error?: string;
          };

          if (parsed.error) {
            throw new Error(parsed.error);
          }

          if (parsed.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelId ? { ...m, text: m.text + parsed.text } : m
              )
            );
          }

          if (Array.isArray(parsed.sources) && parsed.sources.length > 0) {
            const safeSources = parsed.sources.filter((s) =>
              isSafeHttpUrl(s.uri)
            );
            if (safeSources.length > 0) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === modelId ? { ...m, sources: safeSources } : m
                )
              );
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach the Material Gear Specialist.';
      setErrorMsg(message);
      setLastFailedPrompt(trimmed);
      setMessages((prev) =>
        prev.filter((m) => m.id !== modelId && m.id !== userMessage.id)
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setMessages([]);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setIsStreaming(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const searchActive = roleMode === 'search' || useSearch;

  return (
    <>
      {!open && (
        <button
          type="button"
          className="chat-fab"
          aria-label="Ask Material Gear Specialist"
          onClick={() => onOpenChange(true)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>Gear Specialist</span>
        </button>
      )}

      <div
        className="drawer-backdrop"
        hidden={!open}
        onClick={() => onOpenChange(false)}
      />

      <aside
        className="chat-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-drawer-title"
        hidden={!open}
      >
        <div className="drawer-header">
          <div>
            <h2 id="chat-drawer-title" className="drawer-title">
              Gear Specialist
            </h2>
            <p className="chat-context-line">
              {activeFinishName} · {activeSize} · ${activePrice}
            </p>
          </div>

          <div className="chat-header-actions">
            {messages.length > 0 && (
              <button
                type="button"
                className="chat-clear-btn"
                onClick={handleReset}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="Close specialist chat"
              onClick={() => onOpenChange(false)}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 256 256"
                fill="none"
                aria-hidden="true"
              >
                <line
                  x1="200"
                  y1="56"
                  x2="56"
                  y2="200"
                  stroke="currentColor"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
                <line
                  x1="200"
                  y1="200"
                  x2="56"
                  y2="56"
                  stroke="currentColor"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div className="chat-role-bar">
          <div
            className="segmented-control chat-role-switch"
            role="tablist"
            aria-label="Specialist role"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleMode === 'advisor'}
              className={`seg-btn chat-seg-btn${roleMode === 'advisor' ? ' is-active' : ''}`}
              onClick={() => handleSelectRole('advisor')}
            >
              Gear Advisor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleMode === 'care'}
              className={`seg-btn chat-seg-btn${roleMode === 'care' ? ' is-active' : ''}`}
              onClick={() => handleSelectRole('care')}
            >
              Thermal & Care
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleMode === 'search'}
              className={`seg-btn chat-seg-btn${roleMode === 'search' ? ' is-active' : ''}`}
              onClick={() => handleSelectRole('search')}
            >
              Trail Search
            </button>
          </div>

          <label className="chat-search-toggle">
            <input
              type="checkbox"
              checked={searchActive}
              disabled={roleMode === 'search'}
              onChange={(e) => setUseSearch(e.target.checked)}
            />
            <span>Include live Google Search grounding</span>
          </label>
        </div>

        <div className="chat-thread" aria-live="polite">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <p className="chat-empty-heading">
                {roleMode === 'advisor'
                  ? 'Need help picking the right capacity or finish?'
                  : roleMode === 'care'
                    ? 'Questions on thermal prep, lid care, or warranty?'
                    : 'Search live trail weather, hydration facts, or gear comparisons.'}
              </p>
              <p className="chat-empty-sub">
                {roleMode === 'search'
                  ? 'Powered by live Google Search grounding to bring up-to-date trail and outdoor data.'
                  : `Ask about capacity sizing, 24h cold and 12h hot retention, or care for your ${activeFinishName} ${activeSize} flask.`}
              </p>
              <div className="chat-starters">
                {STARTER_PROMPTS[roleMode].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="chat-starter-btn"
                    onClick={() => void sendMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-messages">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`chat-bubble-row ${
                    msg.role === 'user' ? 'is-user' : 'is-model'
                  }`}
                >
                  <div className="chat-bubble-wrap">
                    <div className="chat-bubble">
                      {msg.text ? (
                        msg.text
                      ) : (
                        <span className="chat-typing">Thinking…</span>
                      )}
                    </div>
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="chat-sources">
                        <span className="chat-sources-label">Sources:</span>
                        <ul className="chat-sources-list">
                          {msg.sources.map((src) => (
                            <li key={src.uri}>
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="chat-source-link"
                              >
                                {src.title}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="chat-error-bar" role="alert">
            <span>{errorMsg}</span>
            {lastFailedPrompt && (
              <button
                type="button"
                className="chat-retry-btn"
                onClick={() => void sendMessage(lastFailedPrompt)}
              >
                Retry
              </button>
            )}
          </div>
        )}

        <form
          className="chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
        >
          <textarea
            ref={inputRef}
            className="chat-input"
            rows={1}
            placeholder={
              searchActive
                ? 'Ask with live Google Search...'
                : 'Ask about sizing, insulation, or care...'
            }
            aria-label="Message the Material Gear Specialist"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={2000}
            disabled={isStreaming}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm chat-send-btn"
            disabled={!input.trim() || isStreaming}
          >
            {isStreaming ? 'Sending' : 'Send'}
          </button>
        </form>
      </aside>
    </>
  );
}
