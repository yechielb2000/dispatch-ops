import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  type Content,
  type FunctionDeclaration,
  type Part,
} from 'firebase/ai';
import { firebaseApp, firebaseConfigured } from '../../lib/firebase';
import type { ToolDescriptor } from './types';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_TOOL_STEPS = 10;

function buildSystemPrompt(timezone: string, currentIsoTime: string): string {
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

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  '$schema',
  'additionalProperties',
  'exclusiveMinimum',
  'exclusiveMaximum',
]);

function sanitizeSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeSchema);
  }
  if (node !== null && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;
      out[key] = sanitizeSchema(value);
    }
    return out;
  }
  return node;
}

function toFunctionDeclarations(descriptors: ToolDescriptor[]): FunctionDeclaration[] {
  return descriptors.map((descriptor) => ({
    name: descriptor.name,
    description: descriptor.description,
    parameters: sanitizeSchema(descriptor.inputSchema) as FunctionDeclaration['parameters'],
  }));
}

function toHistoryContents(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
): Content[] {
  return messages.map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));
}

export interface StreamFirebaseChatOptions {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  tools: ToolDescriptor[];
  timezone?: string;
  model?: string;
  signal: AbortSignal;
  onTextDelta: (text: string) => void;
  onToolCall: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

export function isFirebaseAIAvailable(): { available: boolean; reason: string | null } {
  if (!firebaseConfigured) {
    return { available: false, reason: 'FIREBASE_NOT_CONFIGURED' };
  }
  return { available: true, reason: null };
}

export async function streamFirebaseChat({
  messages,
  userPrompt,
  tools,
  timezone = 'Asia/Jerusalem',
  model: requestedModel,
  signal,
  onTextDelta,
  onToolCall,
}: StreamFirebaseChatOptions): Promise<void> {
  const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });
  const modelId = requestedModel?.trim() || DEFAULT_GEMINI_MODEL;

  const model = getGenerativeModel(ai, {
    model: modelId,
    systemInstruction: buildSystemPrompt(timezone, new Date().toISOString()),
    tools: tools.length > 0 ? [{ functionDeclarations: toFunctionDeclarations(tools) }] : undefined,
  });

  const chat = model.startChat({
    history: toHistoryContents(messages),
  });

  let nextInput: string | Part[] = userPrompt;

  for (let step = 0; step < MAX_TOOL_STEPS; step += 1) {
    if (signal.aborted) return;

    const streamResult = await chat.sendMessageStream(nextInput, { signal });

    for await (const chunk of streamResult.stream) {
      if (signal.aborted) return;
      const text = chunk.text();
      if (text) {
        onTextDelta(text);
      }
    }

    if (signal.aborted) return;

    const response = await streamResult.response;
    const functionCalls = response.functionCalls();

    if (!functionCalls || functionCalls.length === 0) {
      return;
    }

    const functionResponseParts: Part[] = [];
    for (const call of functionCalls) {
      if (signal.aborted) return;
      try {
        const result = await onToolCall(call.name, (call.args ?? {}) as Record<string, unknown>);
        functionResponseParts.push({
          functionResponse: {
            name: call.name,
            response:
              result !== null && typeof result === 'object' && !Array.isArray(result)
                ? (result as Record<string, unknown>)
                : { result },
          },
        });
      } catch (err) {
        functionResponseParts.push({
          functionResponse: {
            name: call.name,
            response: {
              error: err instanceof Error ? err.message : String(err),
            },
          },
        });
      }
    }

    nextInput = functionResponseParts;
  }
}
