import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthState, useData } from '../../context';
import { visibleTrips } from '../../trips/model';
import { useTrips } from '../../trips/store';
import { AuthState } from '../../types/types';
import { ChatChart, isChatChart } from '../chart';
import {
  AiError,
  GeminiContent,
  GeminiRequest,
  StreamDebugEvent,
  describeAiError,
  streamGenerate,
} from '../client';
import { AI_LIMITS, AI_MODELS, nextChatModel } from '../config';
import {
  ChatMessage,
  chatSession,
  clearChatSession,
  markInterrupted,
  saveChatSession,
} from '../chatSession';
import { buildDataSummary } from '../context/summary';
import { getAiItems } from '../data';
import {
  createDebugTrace,
  finishDebugTrace,
  formatDebugBytes,
  formatDebugMs,
  formatDebugUsage,
  isAiDebugEnabled,
  pushDebugStep,
  snapshotRequest,
  snapshotResponse,
  snapshotTrace,
} from '../debug';
import { buildChatSystemInstruction, splitFollowUps } from '../prompts';
import { getAiLanguage, getShareDescriptions, getSharePlaces, recordAiUsage } from '../storage';
import { toolDeclarations } from '../tools/definitions';
import { TOOL_LABELS, executeTool } from '../tools/executors';
import { summarizeToolCall } from '../toolSummary';

const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** Keeps the last N user+model pairs. Past turns are already text-only. */
const trimHistory = (history: GeminiContent[]) =>
  history.slice(-AI_LIMITS.maxHistoryTurns * 2);

const logStreamDebug = (
  event: StreamDebugEvent,
  addDebug: (step: Parameters<typeof pushDebugStep>[1]) => void
) => {
  switch (event.type) {
    case 'skipped':
      addDebug({
        kind: 'warn',
        title: `Skipped ${event.model}`,
        subtitle:
          event.reason === 'cooldown'
            ? `On cooldown${event.until ? ` until ${new Date(event.until).toLocaleTimeString()}` : ''}`
            : 'Not available for this key',
        data: { model: event.model, reason: event.reason, until: event.until },
      });
      return;
    case 'attempt': {
      const payload = snapshotRequest(event.model, event.url, event.request);
      addDebug({
        kind: 'request',
        title: event.model,
        subtitle: `${formatDebugBytes(payload)} · ${event.request.contents.length} turn${
          event.request.contents.length === 1 ? '' : 's'
        }`,
        data: payload,
      });
      return;
    }
    case 'http_error':
      addDebug({
        kind: 'error',
        title: `HTTP ${event.status} · ${event.model}`,
        subtitle: event.error.message,
        durationMs: event.durationMs,
        data: {
          model: event.model,
          status: event.status,
          kind: event.error.kind,
          message: event.error.message,
          daily: event.error.daily,
          retryAfterSeconds: event.error.retryAfterSeconds,
          quota: event.error.quota,
        },
      });
      return;
    case 'success': {
      const payload = snapshotResponse(event.result, event.chunkCount);
      const calls = event.result.functionCalls.length;
      addDebug({
        kind: 'response',
        title: event.model,
        subtitle: [
          event.result.finishReason,
          calls ? `${calls} tool call${calls === 1 ? '' : 's'}` : event.result.text ? 'text' : 'empty',
          `${event.chunkCount} chunk${event.chunkCount === 1 ? '' : 's'}`,
          formatDebugUsage(event.result.usage),
        ]
          .filter(Boolean)
          .join(' · '),
        durationMs: event.durationMs,
        data: payload,
      });
    }
  }
};

export function useAiChat(apiKey: string) {
  const { data } = useData();
  const { currency } = useAuthState() as AuthState;
  const [messages, setMessages] = useState<ChatMessage[]>(chatSession.messages);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const sendRef = useRef<(question: string, preferModel?: string) => Promise<void>>(
    async () => undefined
  );
  /** After stop, resend the same question with a faster model. */
  const pendingSwitchRef = useRef<{ text: string; model: string } | null>(null);
  /** Model this in-flight turn started on (for the mid-request faster offer). */
  const inflightPreferRef = useRef<string | null>(null);

  const shareDescriptions = getShareDescriptions();
  const sharePlaces = getSharePlaces();
  const { trips, home } = useTrips();
  const listedTrips = useMemo(() => visibleTrips(trips), [trips]);
  const items = useMemo(() => {
    const base = getAiItems(data.raw || []);
    if (!sharePlaces) {
      return base.map((item) => ({ ...item, city: '', cc: '', trip: '', tripName: '' }));
    }
    const names = new Map(listedTrips.map((trip) => [trip.id, trip.name]));
    return base.map((item) => ({
      ...item,
      tripName: item.trip ? names.get(item.trip) || item.trip : '',
    }));
  }, [data.raw, listedTrips, sharePlaces]);
  const summary = useMemo(
    () =>
      buildDataSummary(
        items,
        currency,
        shareDescriptions,
        sharePlaces ? listedTrips : undefined,
        sharePlaces ? home || undefined : undefined
      ),
    [items, currency, shareDescriptions, sharePlaces, listedTrips, home]
  );

  useEffect(() => {
    chatSession.messages = messages;
    // Streaming updates are frequent; the finished answer is saved once.
    if (!messages.some((m) => m.status === 'streaming')) saveChatSession();
  }, [messages]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      chatSession.messages = markInterrupted(chatSession.messages);
      saveChatSession();
    },
    []
  );

  const patchMessage = useCallback((id: string, patch: Partial<ChatMessage>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  const send = useCallback(
    async (question: string, preferModel?: string) => {
      const trimmed = question.trim();
      if (!trimmed || busyRef.current || !apiKey) return;

      const assistantId = newId();
      const trace = isAiDebugEnabled() ? createDebugTrace() : null;
      const publishDebug = () => {
        if (trace) patchMessage(assistantId, { debug: snapshotTrace(trace) });
      };
      setMessages((prev) => [
        ...prev,
        { id: newId(), role: 'user', text: trimmed, status: 'done' },
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          status: 'streaming',
          activity: 'Thinking',
          ...(trace && { debug: snapshotTrace(trace) }),
        },
      ]);
      busyRef.current = true;
      setBusy(true);
      inflightPreferRef.current = preferModel || AI_MODELS.chat[0];

      const controller = new AbortController();
      abortRef.current = controller;
      const userTurn: GeminiContent = { role: 'user', parts: [{ text: trimmed }] };
      const contents: GeminiContent[] = [...trimHistory(chatSession.history), userTurn];
      const systemInstruction = { parts: [{ text: buildChatSystemInstruction(summary) }] };
      const toolContext = { items, shareDescriptions, sharePlaces, trips: listedTrips, currency };

      let previousText = '';
      let tokens = 0;
      let model: string | undefined;
      const charts: ChatChart[] = [];

      const addDebug = (step: Parameters<typeof pushDebugStep>[1]) => {
        if (!trace) return;
        pushDebugStep(trace, step);
        publishDebug();
      };

      addDebug({
        kind: 'info',
        title: 'Turn started',
        subtitle: `${items.length.toLocaleString()} items · ~${Math.round(summary.length / 4).toLocaleString()} summary tokens`,
        data: {
          question: trimmed,
          language: getAiLanguage(),
          shareDescriptions,
          sharePlaces,
          currency,
          itemCount: items.length,
          historyTurns: Math.floor(chatSession.history.length / 2),
          summaryChars: summary.length,
          summaryTokensEstimate: Math.round(summary.length / 4),
          preferModel: preferModel || null,
          maxToolRounds: AI_LIMITS.maxToolRounds,
          maxOutputTokens: AI_LIMITS.chatMaxOutputTokens,
        },
      });

      try {
        for (let round = 0; round <= AI_LIMITS.maxToolRounds; round++) {
          const forceAnswer = round === AI_LIMITS.maxToolRounds;
          const request: GeminiRequest = {
            systemInstruction,
            contents,
            tools: [{ functionDeclarations: toolDeclarations }],
            ...(forceAnswer && { toolConfig: { functionCallingConfig: { mode: 'NONE' } } }),
            generationConfig: {
              maxOutputTokens: AI_LIMITS.chatMaxOutputTokens,
              thinkingConfig: { thinkingLevel: 'low' },
            },
          };

          if (forceAnswer) {
            addDebug({
              kind: 'warn',
              title: 'Forcing an answer',
              subtitle: `Reached ${AI_LIMITS.maxToolRounds} tool rounds`,
            });
          }

          addDebug({
            kind: 'info',
            title: `Round ${round + 1}`,
            subtitle: forceAnswer ? 'Model must answer without tools' : 'Model may call tools',
          });

          const result = await streamGenerate({
            apiKey,
            tier: 'chat',
            preferModel,
            request,
            signal: controller.signal,
            onText: (text) =>
              patchMessage(assistantId, {
                text: splitFollowUps(previousText ? `${previousText}\n\n${text}` : text).answer,
                activity: undefined,
              }),
            onDebug: (event) => logStreamDebug(event, addDebug),
          });

          const stepTokens = result.usage.totalTokenCount || 0;
          tokens += stepTokens;
          recordAiUsage(stepTokens);
          contents.push({ role: 'model', parts: result.parts, model: result.model });
          model = result.model;
          if (result.text) {
            previousText = previousText ? `${previousText}\n\n${result.text}` : result.text;
          }

          if (!result.functionCalls.length || forceAnswer) break;

          patchMessage(assistantId, {
            activity: TOOL_LABELS[result.functionCalls[0].name] || 'Working',
          });
          contents.push({
            role: 'user',
            parts: result.functionCalls.map((call) => {
              const started = Date.now();
              const { _chart, ...response } = executeTool(call.name, call.args, toolContext);
              addDebug({
                kind: 'tool',
                title: call.name,
                subtitle: TOOL_LABELS[call.name] || 'Working',
                summary: summarizeToolCall(call.name, call.args, response, currency),
                durationMs: Date.now() - started,
                data: {
                  id: call.id || null,
                  arguments: call.args || {},
                  result: response,
                  chart: isChatChart(_chart) ? _chart : undefined,
                },
              });
              if (isChatChart(_chart)) {
                charts.push(_chart);
                patchMessage(assistantId, { charts: [...charts] });
              }
              return {
                functionResponse: {
                  ...(call.id && { id: call.id }),
                  name: call.name,
                  response,
                },
              };
            }),
          });
        }

        const { answer, followUps } = splitFollowUps(previousText);
        if (!answer) {
          throw new AiError('unknown', 'Empty response');
        }

        chatSession.history = [
          ...chatSession.history,
          userTurn,
          { role: 'model', parts: [{ text: answer }] },
        ];
        if (trace) {
          addDebug({
            kind: 'info',
            title: 'Turn finished',
            subtitle: [
              formatDebugMs(Date.now() - trace.startedAt),
              tokens ? `${tokens.toLocaleString()} tokens` : '',
              model || '',
            ]
              .filter(Boolean)
              .join(' · '),
            data: {
              answer,
              followUps,
              tokens,
              model,
              chartCount: charts.length,
            },
          });
        }
        patchMessage(assistantId, {
          text: answer,
          status: 'done',
          activity: undefined,
          tokens,
          model,
          ...(charts.length && { charts }),
          ...(followUps.length && { followUps }),
          ...(trace && { debug: finishDebugTrace(trace) }),
        });
      } catch (error) {
        const stopped = controller.signal.aborted;
        const errorText = describeAiError(error);
        const failedModel =
          (error instanceof AiError && error.model) || preferModel || model || AI_MODELS.chat[0];
        const partial = splitFollowUps(previousText).answer;
        if (trace) {
          addDebug({
            kind: stopped ? 'warn' : 'error',
            title: stopped ? 'Stopped' : 'Turn failed',
            subtitle: errorText,
            data:
              error instanceof AiError
                ? {
                    kind: error.kind,
                    message: error.message,
                    model: error.model,
                    daily: error.daily,
                    retryAfterSeconds: error.retryAfterSeconds,
                    quota: error.quota,
                  }
                : { message: (error as Error)?.message || String(error) },
          });
        }
        // Mid-request model switch removes the in-flight pair before aborting.
        if (!(stopped && pendingSwitchRef.current)) {
          patchMessage(assistantId, {
            text: stopped || !partial ? partial || errorText : `${partial}\n\n_${errorText}_`,
            status: stopped ? 'stopped' : 'error',
            activity: undefined,
            tokens: tokens || undefined,
            failedModel: stopped ? undefined : failedModel,
            ...(trace && { debug: finishDebugTrace(trace) }),
          });
        }
      } finally {
        abortRef.current = null;
        inflightPreferRef.current = null;
        busyRef.current = false;
        setBusy(false);
        const pending = pendingSwitchRef.current;
        if (pending) {
          pendingSwitchRef.current = null;
          setTimeout(() => {
            void sendRef.current(pending.text, pending.model);
          }, 0);
        }
      }
    },
    [apiKey, currency, items, listedTrips, patchMessage, shareDescriptions, sharePlaces, summary]
  );

  sendRef.current = send;

  /** Re-asks the question behind a failed answer, replacing both messages. */
  const retry = useCallback(
    (assistantId: string, preferModel?: string) => {
      if (busyRef.current) return;
      const index = messages.findIndex((m) => m.id === assistantId);
      const question = messages[index - 1];
      if (index < 1 || question?.role !== 'user') return;
      setMessages((prev) => prev.filter((m) => m.id !== assistantId && m.id !== question.id));
      void send(question.text, preferModel);
    },
    [messages, send]
  );

  /**
   * Aborts the in-flight reply and restarts it on `preferModel` (usually the next,
   * lighter chat model). Used by the mid-request "Faster with…" control.
   */
  const switchToFaster = useCallback(
    (preferModel: string) => {
      if (!busyRef.current || !preferModel) return;
      const index = messages.findIndex((m) => m.status === 'streaming');
      const question = index > 0 ? messages[index - 1] : null;
      if (!question || question.role !== 'user') return;

      pendingSwitchRef.current = { text: question.text, model: preferModel };
      setMessages((prev) => prev.filter((_, i) => i !== index && i !== index - 1));
      abortRef.current?.abort();
    },
    [messages]
  );

  const stop = useCallback(() => {
    pendingSwitchRef.current = null;
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    pendingSwitchRef.current = null;
    abortRef.current?.abort();
    clearChatSession();
    setMessages([]);
  }, []);

  const fasterModel = busy ? nextChatModel(inflightPreferRef.current || undefined) : null;

  return {
    messages,
    busy,
    send,
    retry,
    switchToFaster,
    fasterModel,
    stop,
    reset,
    hasData: items.length > 0,
    summaryTokens: Math.round(summary.length / 4),
  };
}
