import type { z } from 'zod';

export type ToolRiskLevel = 'read' | 'write' | 'destructive';

export interface ToolConfirmationRequest {
  toolName: string;
  summary: string;
  details: Record<string, string | number | boolean | undefined>;
  risk: 'write' | 'destructive';
}

export interface ToolContext {
  userId: string;
  requestConfirmation: (request: ToolConfirmationRequest) => Promise<boolean>;
}

export interface AppTool<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  risk: ToolRiskLevel;
  schema: z.ZodType<TInput>;
  summarize?: (input: TInput) => ToolConfirmationRequest;
  execute: (input: TInput, ctx: ToolContext) => Promise<TOutput>;
}

export interface ToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type AIStreamEvent =
  | { requestId: string; type: 'text-delta'; text: string }
  | {
      requestId: string;
      type: 'tool-call';
      toolCallId: string;
      toolName: string;
      args: unknown;
    }
  | { requestId: string; type: 'finish' }
  | { requestId: string; type: 'error'; error: string };

export interface DesktopAIBridge {
  getStatus: () => Promise<{ available: boolean; reason?: string }>;
  startChat: (payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    tools: ToolDescriptor[];
    timezone: string;
  }) => Promise<{ requestId: string }>;
  abortChat: (requestId: string) => Promise<void>;
  submitToolResult: (payload: {
    requestId: string;
    toolCallId: string;
    result?: unknown;
    error?: string;
  }) => Promise<void>;
  onStreamEvent: (callback: (event: AIStreamEvent) => void) => () => void;
}

declare global {
  interface Window {
    desktopAI?: DesktopAIBridge;
  }
}
