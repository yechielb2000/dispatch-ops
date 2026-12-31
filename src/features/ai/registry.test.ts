import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createToolRegistry } from './registry';

describe('AI Tool Registry', () => {
  const registry = createToolRegistry([
    {
      name: 'read_item',
      description: 'Read an item',
      risk: 'read',
      schema: z.object({ id: z.string().min(1) }),
      execute: async (input) => ({ id: input.id, ok: true }),
    },
    {
      name: 'write_item',
      description: 'Write an item',
      risk: 'write',
      schema: z.object({ name: z.string().min(1) }),
      summarize: (input) => ({
        toolName: 'write_item',
        risk: 'write',
        summary: `Create ${input.name}`,
        details: { name: input.name },
      }),
      execute: async (input) => ({ name: input.name, created: true }),
    },
    {
      name: 'delete_item',
      description: 'Delete an item',
      risk: 'destructive',
      schema: z.object({ id: z.string().min(1) }),
      execute: async (input) => ({ id: input.id, deleted: true }),
    },
  ]);

  it('rejects unauthenticated execution', async () => {
    await expect(
      registry.executeToolCall(
        'read_item',
        { id: '1' },
        { userId: '', requestConfirmation: async () => true },
      ),
    ).rejects.toThrow('Unauthorized');
  });

  it('rejects unknown tools', async () => {
    await expect(
      registry.executeToolCall(
        'non_existent',
        {},
        { userId: 'user-1', requestConfirmation: async () => true },
      ),
    ).rejects.toThrow('Unknown tool');
  });

  it('validates tool arguments with Zod', async () => {
    await expect(
      registry.executeToolCall(
        'read_item',
        { id: '' },
        { userId: 'user-1', requestConfirmation: async () => true },
      ),
    ).rejects.toThrow('Invalid tool arguments');
  });

  it('executes read tools without confirmation', async () => {
    const requestConfirmation = vi.fn(async () => false);
    const result = await registry.executeToolCall(
      'read_item',
      { id: 'abc' },
      { userId: 'user-1', requestConfirmation },
    );
    expect(requestConfirmation).not.toHaveBeenCalled();
    expect(result).toEqual({ id: 'abc', ok: true });
  });

  it('requires confirmation for write tools and cancels when rejected', async () => {
    const requestConfirmation = vi.fn(async () => false);
    const result = await registry.executeToolCall(
      'write_item',
      { name: 'Test' },
      { userId: 'user-1', requestConfirmation },
    );
    expect(requestConfirmation).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ cancelled: true, message: 'הפעולה בוטלה על ידי המשתמש.' });
  });

  it('executes destructive tools only after explicit confirmation', async () => {
    const requestConfirmation = vi.fn(async () => true);
    const result = await registry.executeToolCall(
      'delete_item',
      { id: 'trip-99' },
      { userId: 'user-1', requestConfirmation },
    );
    expect(requestConfirmation).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ id: 'trip-99', deleted: true });
  });

  it('exports JSON schema descriptors for all tools', () => {
    const descriptors = registry.getDescriptors();
    expect(descriptors).toHaveLength(3);
    expect(descriptors.map((d) => d.name)).toEqual(['read_item', 'write_item', 'delete_item']);
    expect(descriptors[0]?.inputSchema).toHaveProperty('type', 'object');
  });
});
