import { useCallback, useEffect, useRef, useState } from 'react';
import { isFirebaseAIAvailable, streamFirebaseChat } from './firebaseAiClient';
import { dispatchToolRegistry } from './tools';
import type { ToolConfirmationRequest } from './types';

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export interface PendingConfirmation {
  request: ToolConfirmationRequest;
  resolve: (approved: boolean) => void;
}

export function useAssistantChat(userId: string | undefined) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiStatus = isFirebaseAIAvailable();
  const available = aiStatus.available;
  const unavailableReason = aiStatus.reason;

  const abortControllerRef = useRef<AbortController | null>(null);
  const userIdRef = useRef<string | undefined>(userId);
  userIdRef.current = userId;

  useEffect(() => {
    setMessages([]);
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
      if (!trimmed || !available || isStreaming || !currentUid) return;

      setError(null);
      const userMessage: ChatMessageItem = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: trimmed,
      };
      const priorMessages = messages;
      setMessages([...priorMessages, userMessage]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        await streamFirebaseChat({
          messages: priorMessages.map((m) => ({ role: m.role, content: m.content })),
          userPrompt: trimmed,
          tools: dispatchToolRegistry.getDescriptors(),
          timezone: 'Asia/Jerusalem',
          signal: controller.signal,
          onTextDelta: (delta) => {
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
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'אירעה שגיאה בתקשורת עם העוזר.');
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
        setActiveToolName(null);
      }
    },
    [available, isStreaming, messages],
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
    setError(null);
  }, [abort]);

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
    isStreaming,
    activeToolName,
    pendingConfirmation,
    error,
    available,
    unavailableReason,
    sendMessage,
    abort,
    resetConversation,
    resolveConfirmation,
  };
}
