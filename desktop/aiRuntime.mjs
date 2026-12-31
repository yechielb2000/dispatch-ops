import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { jsonSchema, stepCountIs, streamText, tool } from 'ai';
import { randomUUID } from 'node:crypto';

const activeRequests = new Map();

function getApiKey() {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || '';
  return key.trim();
}

export function isAIAvailable() {
  const key = getApiKey();
  if (!key) {
    return {
      available: false,
      reason: 'MISSING_API_KEY',
    };
  }
  return { available: true };
}

function buildSystemPrompt(timezone, currentIsoTime) {
  return [
    'You are the embedded operational AI assistant for Dispatch Ops, an Israeli transport & fleet operations application.',
    `Current time: ${currentIsoTime} (Timezone: ${timezone}).`,
    'Conventions: Asia/Jerusalem timezone, Gregorian dates, Sunday-first weeks, ILS (₪) currency.',
    'Rules:',
    '- Understand requests in Hebrew and English, and always respond in the same language the user used.',
    '- Use the provided tools to retrieve real application data before answering factual questions about trips, customers, drivers, vehicles, or finances.',
    '- Never fabricate records, IDs, amounts, availability, or operation results.',
    '- If required information is missing (e.g. customer or departure time when creating a trip), ask the user for the missing information instead of guessing.',
    '- If an operation fails or is cancelled by the user, explain clearly and never claim it succeeded.',
    '- Do not expose internal tool names, JSON schemas, or implementation details to the user.',
    '- Summarize completed actions clearly and concisely.',
  ].join('\n');
}

export async function startChatSession({ messages, tools: toolDescriptors, timezone, emit }) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured in the desktop environment.');
  }

  const requestId = randomUUID();
  const controller = new AbortController();
  const pendingTools = new Map();

  activeRequests.set(requestId, { controller, pendingTools });

  const google = createGoogleGenerativeAI({ apiKey });
  const model = google('gemini-3.5-flash-lite');

  const sdkTools = {};
  for (const descriptor of toolDescriptors) {
    sdkTools[descriptor.name] = tool({
      description: descriptor.description,
      inputSchema: jsonSchema(descriptor.inputSchema),
      execute: async (input, { toolCallId }) => {
        if (controller.signal.aborted) {
          throw new Error('Request aborted');
        }
        return new Promise((resolve, reject) => {
          pendingTools.set(toolCallId, { resolve, reject });
          emit({
            requestId,
            type: 'tool-call',
            toolCallId,
            toolName: descriptor.name,
            args: input,
          });
        });
      },
    });
  }

  const run = async () => {
    try {
      const result = streamText({
        model,
        system: buildSystemPrompt(timezone || 'Asia/Jerusalem', new Date().toISOString()),
        messages,
        tools: sdkTools,
        stopWhen: stepCountIs(10),
        abortSignal: controller.signal,
      });

      for await (const part of result.fullStream) {
        if (controller.signal.aborted) break;
        if (part.type === 'text-delta') {
          emit({
            requestId,
            type: 'text-delta',
            text: part.text,
          });
        } else if (part.type === 'error') {
          emit({
            requestId,
            type: 'error',
            error: part.error instanceof Error ? part.error.message : String(part.error),
          });
        }
      }

      if (!controller.signal.aborted) {
        emit({ requestId, type: 'finish' });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        emit({
          requestId,
          type: 'error',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      for (const { reject } of pendingTools.values()) {
        reject(new Error('Chat session ended'));
      }
      pendingTools.clear();
      activeRequests.delete(requestId);
    }
  };

  void run();
  return { requestId };
}

export function submitToolResult({ requestId, toolCallId, result, error }) {
  const session = activeRequests.get(requestId);
  if (!session) return;
  const pending = session.pendingTools.get(toolCallId);
  if (!pending) return;
  session.pendingTools.delete(toolCallId);
  if (error) {
    pending.reject(new Error(error));
  } else {
    pending.resolve(result);
  }
}

export function abortChatSession(requestId) {
  const session = activeRequests.get(requestId);
  if (!session) return;
  session.controller.abort();
  for (const { reject } of session.pendingTools.values()) {
    reject(new Error('Request aborted by user'));
  }
  session.pendingTools.clear();
  activeRequests.delete(requestId);
}
