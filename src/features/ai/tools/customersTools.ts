import { z } from 'zod';
import {
  createCustomer,
  getCustomerById,
  getCustomers,
  getCustomerTrips,
  updateCustomer,
} from '../../customers/repository';
import type { AppTool } from '../types';

const searchCustomersSchema = z.object({
  query: z.string().optional().describe('Optional text filter on name, phone, email, or address'),
  activeOnly: z.boolean().optional().default(true),
});

const getCustomerSchema = z.object({
  customerId: z.string().min(1),
});

const createCustomerSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
});

const updateCustomerSchema = z.object({
  customerId: z.string().min(1),
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
});

export const customersTools: AppTool<any, any>[] = [
  {
    name: 'search_customers',
    description: 'Search and list customers by name, phone, email, or address.',
    risk: 'read',
    schema: searchCustomersSchema,
    execute: async (input: z.infer<typeof searchCustomersSchema>) => {
      const customers = await getCustomers();
      const q = input.query?.trim().toLowerCase() ?? '';
      const filtered = customers.filter((c) => {
        if (input.activeOnly && !c.isActive) return false;
        if (!q) return true;
        return [c.name, c.phone, c.email, c.address].some((v) => v?.toLowerCase().includes(q));
      });
      return { count: filtered.length, customers: filtered.slice(0, 50) };
    },
  },
  {
    name: 'get_customer',
    description: 'Retrieve customer details by customerId.',
    risk: 'read',
    schema: getCustomerSchema,
    execute: async (input: z.infer<typeof getCustomerSchema>) => {
      const customer = await getCustomerById(input.customerId);
      if (!customer) throw new Error('Customer not found');
      return customer;
    },
  },
  {
    name: 'get_customer_trips',
    description: 'Retrieve a customer trip history by customerId.',
    risk: 'read',
    schema: getCustomerSchema,
    execute: async (input: z.infer<typeof getCustomerSchema>) => {
      const trips = await getCustomerTrips(input.customerId);
      return {
        count: trips.length,
        trips: trips.map((t) => ({
          ...t,
          startAt: t.startAt.toISOString(),
        })),
      };
    },
  },
  {
    name: 'create_customer',
    description: 'Create a new customer. Requires user confirmation.',
    risk: 'write',
    schema: createCustomerSchema,
    summarize: (input) => ({
      toolName: 'create_customer',
      risk: 'write',
      summary: `יצירת לקוח חדש: ${input.name}`,
      details: {
        שם: input.name,
        טלפון: input.phone,
        אימייל: input.email,
        כתובת: input.address,
      },
    }),
    execute: async (input: z.infer<typeof createCustomerSchema>) => {
      const ref = await createCustomer(input);
      return { id: ref.id, created: true };
    },
  },
  {
    name: 'update_customer',
    description: 'Update an existing customer. Requires user confirmation.',
    risk: 'write',
    schema: updateCustomerSchema,
    summarize: (input) => ({
      toolName: 'update_customer',
      risk: 'write',
      summary: `עדכון פרטי לקוח ${input.customerId}`,
      details: {
        מזהה_לקוח: input.customerId,
        שם: input.name,
        טלפון: input.phone,
        אימייל: input.email,
        כתובת: input.address,
      },
    }),
    execute: async (input: z.infer<typeof updateCustomerSchema>) => {
      const existing = await getCustomerById(input.customerId);
      if (!existing) throw new Error('Customer not found');
      await updateCustomer(input.customerId, {
        name: input.name ?? existing.name,
        phone: input.phone ?? existing.phone,
        email: input.email ?? existing.email,
        address: input.address ?? existing.address,
        notes: input.notes ?? existing.notes,
      });
      return { id: input.customerId, updated: true };
    },
  },
];
