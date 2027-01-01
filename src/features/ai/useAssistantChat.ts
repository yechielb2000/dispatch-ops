import { useCallback, useEffect, useRef, useState } from 'react';
import { isFirebaseAIAvailable, streamFirebaseChat } from './firebaseAiClient';
import { dispatchToolRegistry } from './tools';
import type { ToolConfirmationRequest } from './types';
import {
  appendAssistantSessionMessage,
  createAssistantSession,
  getAssistantSessionMessages,
  getAssistantSessions,
} from './assistantSessionsRepository';
import type { AssistantSession, AssistantSessionMessage } from './assistantSessionsRepository';

export type ChatMessageItem = AssistantSessionMessage;

export interface PendingConfirmation {
  request: ToolConfirmationRequest;
  resolve: (approved: boolean) => void;
}

export function useAssistantChat(userId: string | undefined) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [sessions, setSessions] = useState<AssistantSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiStatus = isFirebaseAIAvailable();
  const available = aiStatus.available;
  const unavailableReason = aiStatus.reason;

  const abortControllerRef = useRef<AbortController | null>(null);
  const userIdRef = useRef<string | undefined>(userId);
  const activeSessionIdRef = useRef<string | null>(null);
  userIdRef.current = userId;

  useEffect(() => {
    setMessages([]);
    setSessions([]);
    setCurrentSessionId(null);
    activeSessionIdRef.current = null;
    setIsLoadingHistory(false);
    setHistoryError(null);
    setError(null);
    setActiveToolName(null);
    setPendingConfirmation(null);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  }, [userId]);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      const currentUid = userIdRef.current;
      if (!trimmed || !available || isStreaming || !currentUid) return false;

      setError(null);
      const priorMessages = messages;
      setIsStreaming(true);
      const controller = new AbortController();
      abortControllerRef.current = controller;
      let sessionId = currentSessionId;
      let assistantResponse = '';
      let userMessageSaved = false;

      try {
        if (sessionId) {
          const userMessage = await appendAssistantSessionMessage(sessionId, {
            role: 'user',
            content: trimmed,
          });
          userMessageSaved = true;
          setMessages([...priorMessages, userMessage]);
        } else {
          const created = await createAssistantSession(trimmed);
          sessionId = created.sessionId;
          userMessageSaved = true;
          setCurrentSessionId(created.sessionId);
          activeSessionIdRef.current = created.sessionId;
          setMessages([...priorMessages, created.message]);
        }
        if (controller.signal.aborted || userIdRef.current !== currentUid) return false;

        await streamFirebaseChat({
          messages: priorMessages.map((m) => ({ role: m.role, content: m.content })),
          userPrompt: trimmed,
          tools: dispatchToolRegistry.getDescriptors(),
          timezone: 'Asia/Jerusalem',
          signal: controller.signal,
          onTextDelta: (delta) => {
            assistantResponse += delta;
            if (activeSessionIdRef.current !== sessionId) return;
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === 'assistant') {
                return [...prev.slice(0, -1), { ...last, content: last.content + delta }];
              }
              return [
                ...prev,
                { id: `assistant-${Date.now()}`, role: 'assistant', content: delta },
              ];
            });
          },
          onToolCall: async (toolName, args) => {
            const uid = userIdRef.current;
            if (!uid) {
              throw new Error('User is not authenticated');
            }
            setActiveToolName(toolName);
            try {
              const requestConfirmation = (request: ToolConfirmationRequest) =>
                new Promise<boolean>((resolve) => {
                  setPendingConfirmation({ request, resolve });
                });

              return await dispatchToolRegistry.executeToolCall(toolName, args, {
                userId: uid,
                requestConfirmation,
              });
            } finally {
              setActiveToolName(null);
            }
          },
        });
        return true;
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'אירעה שגיאה בתקשורת עם העוזר.');
        }
        return userMessageSaved;
      } finally {
        if (assistantResponse.trim() && sessionId && userIdRef.current === currentUid) {
          try {
            const savedMessage = await appendAssistantSessionMessage(sessionId, {
              role: 'assistant',
              content: assistantResponse,
            });
            if (activeSessionIdRef.current === sessionId) {
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                return last?.role === 'assistant'
                  ? [...prev.slice(0, -1), savedMessage]
                  : [...prev, savedMessage];
              });
            }
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'לא ניתן לשמור את תשובת העוזר.');
          }
        }
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
        setActiveToolName(null);
      }
    },
    [available, currentSessionId, isStreaming, messages],
  );

  const abort = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (pendingConfirmation) {
      pendingConfirmation.resolve(false);
      setPendingConfirmation(null);
    }
    setIsStreaming(false);
    setActiveToolName(null);
  }, [pendingConfirmation]);

  const resetConversation = useCallback(() => {
    abort();
    setMessages([]);
    setCurrentSessionId(null);
    activeSessionIdRef.current = null;
    setError(null);
  }, [abort]);

  const refreshHistory = useCallback(async () => {
    const requestUserId = userIdRef.current;
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const loadedSessions = await getAssistantSessions();
      if (userIdRef.current === requestUserId) setSessions(loadedSessions);
    } catch (cause) {
      if (userIdRef.current === requestUserId) {
        setHistoryError(
          cause instanceof Error ? cause.message : 'לא ניתן לטעון את היסטוריית השיחות.',
        );
      }
    } finally {
      if (userIdRef.current === requestUserId) setIsLoadingHistory(false);
    }
  }, []);

  const loadSession = useCallback(async (sessionId: string) => {
    const requestUserId = userIdRef.current;
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const savedMessages = await getAssistantSessionMessages(sessionId);
      if (userIdRef.current !== requestUserId) return false;
      setMessages(savedMessages);
      setCurrentSessionId(sessionId);
      activeSessionIdRef.current = sessionId;
      setError(null);
      return true;
    } catch (cause) {
      if (userIdRef.current === requestUserId) {
        setHistoryError(cause instanceof Error ? cause.message : 'לא ניתן לפתוח את השיחה.');
      }
      return false;
    } finally {
      if (userIdRef.current === requestUserId) setIsLoadingHistory(false);
    }
  }, []);

  const resolveConfirmation = useCallback(
    (approved: boolean) => {
      if (!pendingConfirmation) return;
      pendingConfirmation.resolve(approved);
      setPendingConfirmation(null);
    },
    [pendingConfirmation],
  );

  return {
    messages,
    sessions,
    isStreaming,
    isLoadingHistory,
    historyError,
    activeToolName,
    pendingConfirmation,
    error,
    available,
    unavailableReason,
    sendMessage,
    abort,
    resetConversation,
    refreshHistory,
    loadSession,
    resolveConfirmation,
  };
}
