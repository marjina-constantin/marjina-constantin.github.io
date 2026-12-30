import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowUp,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Lightbulb,
  MessagesSquare,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import AiMarkdown from '../../components/ai/AiMarkdown';
import LazyAiChatChart from '../../components/ai/LazyAiChatChart';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useDataFetcher } from '../../hooks/useDataFetcher';
import { useAiApiKey } from '../../ai/hooks/useAiApiKey';
import { useAiChat } from '../../ai/hooks/useAiChat';
import { useSpeechInput } from '../../ai/hooks/useSpeechInput';
import {
  SuggestedPrompt,
  pickSuggestedPrompts,
} from '../../ai/suggestedPrompts';
import { buildDataPrompts } from '../../ai/dataPrompts';
import { getAiItems } from '../../ai/data';
import { getShareDescriptions, getSharePlaces } from '../../ai/storage';
import { useData } from '../../context';
import { ChatMessage } from '../../ai/chatSession';
import {
  AI_FASTER_OFFER_DELAY_MS,
  AI_STORAGE_KEYS,
  modelLabel,
  nextChatModel,
} from '../../ai/config';
import { isAiDebugEnabled } from '../../ai/debug';
import AiDebugPanel from '../../components/ai/AiDebugPanel';

const formatTokens = (tokens: number) =>
  tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : `${tokens}`;

const useOnline = () => {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
};

const CopyButton: React.FC<{ text: string; label: string }> = ({
  text,
  label,
}) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <button type="button" onClick={copy} aria-label={label}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
};

const UserMessage: React.FC<{ message: ChatMessage }> = ({ message }) => (
  <div className="ai-message ai-message--user">
    <div className="ai-message__column">
      <div className="ai-message__body">{message.text}</div>
      {message.text && (
        <div className="ai-message__footer">
          <CopyButton text={message.text} label="Copy message" />
        </div>
      )}
    </div>
  </div>
);

const AssistantMessage: React.FC<{
  message: ChatMessage;
  onRetry?: () => void;
  onRetryAlt?: () => void;
  onFaster?: () => void;
  onFollowUp?: (question: string) => void;
  altModel?: string | null;
  fasterModel?: string | null;
}> = ({
  message,
  onRetry,
  onRetryAlt,
  onFaster,
  onFollowUp,
  altModel,
  fasterModel,
}) => {
  const waiting = message.status === 'streaming' && !message.text;
  const showFaster = waiting && onFaster && fasterModel;

  return (
    <div
      className={`ai-message ai-message--assistant ai-message--${message.status}`}
    >
      <div className="ai-message__avatar" aria-hidden>
        <Sparkles size={16} />
      </div>
      <div className="ai-message__body">
        {message.charts?.map((chart, index) => (
          <LazyAiChatChart key={`${message.id}-${index}`} spec={chart} />
        ))}
        {waiting && (
          <div className="ai-message__waiting">
            {message.activity && (
              <div className="ai-message__activity">
                <span className="ai-shimmer">{message.activity}…</span>
              </div>
            )}
            {showFaster && (
              <button
                type="button"
                className="ai-message__faster"
                onClick={onFaster}
              >
                <Zap size={14} />
                Faster with {modelLabel(fasterModel)}
              </button>
            )}
          </div>
        )}
        {message.text && <AiMarkdown text={message.text} />}
        {message.status !== 'streaming' && message.text && (
          <div className="ai-message__footer">
            <CopyButton text={message.text} label="Copy answer" />
            {onRetry && (
              <button
                type="button"
                className="ai-message__retry"
                onClick={onRetry}
              >
                <RefreshCw size={14} />
                Retry
              </button>
            )}
            {onRetryAlt && altModel && (
              <button
                type="button"
                className="ai-message__retry"
                onClick={onRetryAlt}
              >
                <RefreshCw size={14} />
                Retry with {modelLabel(altModel)}
              </button>
            )}
            {message.status === 'stopped' && <span>Stopped</span>}
            {!!message.tokens && (
              <span>{formatTokens(message.tokens)} tokens</span>
            )}
            {modelLabel(message.model) && (
              <span>{modelLabel(message.model)}</span>
            )}
          </div>
        )}
        {message.status === 'done' && !!message.followUps?.length && onFollowUp && (
          <div className="ai-followups">
            {message.followUps.map((question) => (
              <button
                key={question}
                type="button"
                className="ai-chip"
                onClick={() => onFollowUp(question)}
              >
                {question}
              </button>
            ))}
          </div>
        )}
        {isAiDebugEnabled() && message.debug && <AiDebugPanel trace={message.debug} />}
      </div>
    </div>
  );
};

const Chat: React.FC<{ apiKey: string; dataLoading: boolean }> = ({
  apiKey,
  dataLoading,
}) => {
  const {
    messages,
    busy,
    send,
    retry,
    switchToFaster,
    fasterModel,
    stop,
    reset,
    hasData,
    summaryTokens,
  } = useAiChat(apiKey);
  const [input, setInput] = useState('');
  const [offerFaster, setOfferFaster] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(
    () => localStorage.getItem(AI_STORAGE_KEYS.chatShowSuggestions) === 'true'
  );

  useEffect(() => {
    if (!busy || !fasterModel) {
      setOfferFaster(false);
      return;
    }
    const timer = window.setTimeout(
      () => setOfferFaster(true),
      AI_FASTER_OFFER_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [busy, fasterModel]);
  useEffect(() => {
    if (showSuggestions) {
      localStorage.setItem(AI_STORAGE_KEYS.chatShowSuggestions, 'true');
    } else {
      localStorage.removeItem(AI_STORAGE_KEYS.chatShowSuggestions);
    }
  }, [showSuggestions]);
  const { data } = useData();
  const [suggestions, setSuggestions] = useState<SuggestedPrompt[] | null>(
    null
  );
  const shuffleSuggestions = useCallback(
    () =>
      setSuggestions(
        pickSuggestedPrompts(
          buildDataPrompts(getAiItems(data.raw || []), getShareDescriptions(), getSharePlaces())
        )
      ),
    [data.raw]
  );

  // Picked once when data is first available; later syncs don't reshuffle.
  useEffect(() => {
    if (!suggestions && data.raw?.length) shuffleSuggestions();
  }, [suggestions, data.raw, shuffleSuggestions]);
  const online = useOnline();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastMessage = messages[messages.length - 1];
  const lastText = lastMessage?.text;
  const lastCharts = lastMessage?.charts?.length;
  const lastFollowUps = lastMessage?.followUps?.length;
  const lastDebug = lastMessage?.debug?.steps.length;
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, lastText, lastCharts, lastFollowUps, lastDebug, showSuggestions, offerFaster]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const speechPrefixRef = useRef('');
  const speech = useSpeechInput((text) =>
    setInput(
      speechPrefixRef.current ? `${speechPrefixRef.current} ${text}` : text
    )
  );

  const toggleSpeech = () => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    speechPrefixRef.current = input.trim();
    speech.start();
  };

  const canSend = online && hasData && !busy && input.trim().length > 0;

  const submit = (text = input) => {
    if (!online || !hasData || busy || !text.trim()) return;
    speech.stop();
    setShowSuggestions(false);
    send(text);
    setInput('');
  };

  const startNewChat = () => {
    setShowSuggestions(false);
    reset();
  };

  const hasChat = messages.length > 0;
  const suggestionsVisible = !hasChat || showSuggestions;

  const placeholder = !online
    ? 'Offline: the assistant needs a connection'
    : !hasData
      ? 'Loading your data…'
      : speech.listening
        ? 'Listening…'
        : 'Ask about your money…';

  return (
    <div className="ai-chat">
      {suggestionsVisible ? (
        <div className="ai-chat__empty">
          <div className="ai-chat__empty-icon">
            <Sparkles size={28} />
          </div>
          <p>
            Ask anything about your expenses and income. Numbers are calculated
            on your device from your data.
          </p>
          {suggestions && (
            <>
              <div className="ai-chips">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt.text}
                    type="button"
                    className={`ai-chip${prompt.personal ? ' ai-chip--personal' : ''}`}
                    disabled={!online || !hasData || dataLoading}
                    onClick={() => submit(prompt.text)}
                    title={prompt.personal ? 'Based on your data' : undefined}
                  >
                    {prompt.personal && <Fingerprint size={13} />}
                    {prompt.text}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="ai-chat__shuffle"
                onClick={shuffleSuggestions}
              >
                <Shuffle size={14} />
                More ideas
              </button>
            </>
          )}
          {hasData && (
            <span className="ai-chat__meta">
              Data overview: ~{formatTokens(summaryTokens)} tokens per request
            </span>
          )}
          {hasChat && (
            <button
              type="button"
              className="ai-chat__back"
              onClick={() => setShowSuggestions(false)}
            >
              <MessagesSquare size={14} />
              Back to conversation (
              {messages.filter((m) => m.role === 'user').length})
            </button>
          )}
        </div>
      ) : (
        <div className="ai-chat__messages">
          {messages.map((message, index) => {
            const canRetry =
              index === messages.length - 1 &&
              message.status === 'error' &&
              online &&
              !busy;
            const altModel = canRetry ? nextChatModel(message.failedModel) : null;
            const latest = index === messages.length - 1;
            const canOfferFaster =
              latest &&
              offerFaster &&
              !!fasterModel &&
              message.status === 'streaming' &&
              !message.text;
            return message.role === 'user' ? (
              <UserMessage key={message.id} message={message} />
            ) : (
              <AssistantMessage
                key={message.id}
                message={message}
                onFollowUp={latest && !busy ? submit : undefined}
                onRetry={canRetry ? () => retry(message.id) : undefined}
                onRetryAlt={
                  altModel ? () => retry(message.id, altModel) : undefined
                }
                onFaster={
                  canOfferFaster
                    ? () => switchToFaster(fasterModel)
                    : undefined
                }
                altModel={altModel}
                fasterModel={canOfferFaster ? fasterModel : null}
              />
            );
          })}
          <div ref={endRef} />
        </div>
      )}

      <div className="ai-composer-dock">
        <form
          className="ai-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {hasChat && (
            <button
              type="button"
              className="ai-composer__new"
              onClick={startNewChat}
              aria-label="New chat"
              title="New chat (clears the conversation)"
            >
              <RotateCcw size={18} />
            </button>
          )}
          {hasChat && (
            <button
              type="button"
              className={`ai-composer__new${showSuggestions ? ' is-active' : ''}`}
              onClick={() => setShowSuggestions((value) => !value)}
              aria-label={
                showSuggestions ? 'Back to conversation' : 'Suggested questions'
              }
              aria-pressed={showSuggestions}
              title={
                showSuggestions ? 'Back to conversation' : 'Suggested questions'
              }
            >
              <Lightbulb size={18} />
            </button>
          )}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={placeholder}
            disabled={!online || !hasData}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            aria-label="Message"
          />
          {speech.supported && (
            <button
              type="button"
              className={`ai-composer__mic${speech.listening ? ' is-listening' : ''}`}
              onClick={toggleSpeech}
              disabled={!online || !hasData}
              aria-label={
                speech.listening ? 'Stop voice input' : 'Ask with your voice'
              }
              aria-pressed={speech.listening}
              title={speech.listening ? 'Stop' : 'Ask with your voice'}
            >
              {speech.listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          )}
          {busy ? (
            <button
              type="button"
              className="ai-composer__send"
              onClick={stop}
              aria-label="Stop"
            >
              <Square size={16} />
            </button>
          ) : (
            <button
              type="submit"
              className="ai-composer__send"
              disabled={!canSend}
              aria-label="Send"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </form>
        {speech.error ? (
          <p className="ai-disclaimer ai-disclaimer--error" role="alert">
            {speech.error}
          </p>
        ) : (
          <p className="ai-disclaimer">
            {isAiDebugEnabled()
              ? 'Debug is on. Each reply includes the request trail.'
              : 'AI can make mistakes. Check important numbers.'}
          </p>
        )}
      </div>
    </div>
  );
};

const Assistant = () => {
  const { loading } = useDataFetcher();
  const { apiKey, status } = useAiApiKey();

  return (
    <div className="assistant-page">
      <h2 className="page-title">Assistant</h2>
      {status === 'loading' && <PageLoader />}
      {status === 'missing' && (
        <div className="ai-setup">
          <div className="ai-chat__empty-icon">
            <KeyRound size={26} />
          </div>
          <p>
            Add your Gemini API key in your profile to use the assistant. You
            can create a free key in Google AI Studio.
          </p>
          <NavLink to="/expenses/user" className="button ai-setup__button">
            Open profile
          </NavLink>
        </div>
      )}
      {status === 'ready' && <Chat apiKey={apiKey} dataLoading={loading} />}
    </div>
  );
};

export default Assistant;
