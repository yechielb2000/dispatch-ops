import { z } from 'zod';
import type { AppTool, ToolContext, ToolDescriptor } from './types';

export interface ToolRegistry {
  getDescriptors: () => ToolDescriptor[];
  getTool: (name: string) => AppTool<unknown, unknown> | undefined;
  executeToolCall: (name: string, rawArgs: unknown, ctx: ToolContext) => Promise<unknown>;
}

export function createToolRegistry(tools: AppTool<any, any>[]): ToolRegistry {
  const toolMap = new Map<string, AppTool<unknown, unknown>>();
  for (const tool of tools) {
    if (toolMap.has(tool.name)) {
      throw new Error(`Duplicate AI tool registration: ${tool.name}`);
    }
    toolMap.set(tool.name, tool);
  }

  return {
    getDescriptors: () =>
      Array.from(toolMap.values()).map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: z.toJSONSchema(tool.schema) as Record<string, unknown>,
      })),

    getTool: (name: string) => toolMap.get(name),

    executeToolCall: async (name: string, rawArgs: unknown, ctx: ToolContext) => {
      if (!ctx.userId || !ctx.userId.trim()) {
        throw new Error('Unauthorized: user must be signed in to execute tools.');
      }

      const tool = toolMap.get(name);
      if (!tool) {
        throw new Error(`Unknown tool: ${name}`);
      }

      const parsed = tool.schema.safeParse(rawArgs ?? {});
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
          .join('; ');
        throw new Error(`Invalid tool arguments: ${issues}`);
      }

      if (tool.risk !== 'read') {
        const confirmation = tool.summarize
          ? tool.summarize(parsed.data)
          : {
              toolName: tool.name,
              summary: `Confirm ${tool.name}`,
              details: parsed.data as Record<string, string | number | boolean | undefined>,
              risk: tool.risk,
            };
        const approved = await ctx.requestConfirmation(confirmation);
        if (!approved) {
          return {
            cancelled: true,
            message: 'הפעולה בוטלה על ידי המשתמש.',
          };
        }
      }

      return tool.execute(parsed.data, ctx);
    },
  };
}
