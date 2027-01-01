import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { businessCollection, businessDocument } from '../../lib/businessData';
import { db } from '../../lib/firebase';

export interface AssistantSession {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssistantSessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const sessionTitle = (message: string) => {
  const characters = Array.from(message.trim());
  return characters.length > 72 ? `${characters.slice(0, 69).join('')}…` : characters.join('');
};

const parseSession = (id: string, value: Record<string, unknown>): AssistantSession => {
  if (
    typeof value.title !== 'string' ||
    !(value.createdAt instanceof Timestamp) ||
    !(value.updatedAt instanceof Timestamp)
  ) {
    throw new Error(`Assistant session ${id} is invalid`);
  }
  return {
    id,
    title: value.title,
    createdAt: value.createdAt.toDate(),
    updatedAt: value.updatedAt.toDate(),
  };
};

const validateSessionId = (id: string) => {
  if (!id.trim() || id.includes('/')) throw new Error('Assistant session ID is invalid');
};

export const createAssistantSession = async (
  firstMessage: string,
): Promise<{ sessionId: string; message: AssistantSessionMessage }> => {
  const content = firstMessage.trim();
  if (!content) throw new Error('Assistant message cannot be empty');
  const sessionRef = doc(businessCollection('assistantSessions'));
  const messageRef = doc(collection(sessionRef, 'messages'));
  const createdAt = Timestamp.now();
  const batch = writeBatch(db);
  batch.set(sessionRef, {
    title: sessionTitle(content),
    createdAt,
    updatedAt: createdAt,
  });
  batch.set(messageRef, { role: 'user', content, createdAt });
  await batch.commit();
  return {
    sessionId: sessionRef.id,
    message: { id: messageRef.id, role: 'user', content },
  };
};

export const appendAssistantSessionMessage = async (
  sessionId: string,
  message: Omit<AssistantSessionMessage, 'id'>,
): Promise<AssistantSessionMessage> => {
  validateSessionId(sessionId);
  if ((message.role !== 'user' && message.role !== 'assistant') || !message.content.trim()) {
    throw new Error('Assistant message is invalid');
  }
  const sessionRef = businessDocument('assistantSessions', sessionId);
  const messageRef = doc(collection(sessionRef, 'messages'));
  const createdAt = Timestamp.now();
  const batch = writeBatch(db);
  batch.set(messageRef, { ...message, content: message.content.trim(), createdAt });
  batch.update(sessionRef, { updatedAt: createdAt });
  await batch.commit();
  return { id: messageRef.id, ...message, content: message.content.trim() };
};

export const getAssistantSessions = async (): Promise<AssistantSession[]> => {
  const snapshot = await getDocs(
    query(businessCollection('assistantSessions'), orderBy('updatedAt', 'desc')),
  );
  return snapshot.docs.map((item) => parseSession(item.id, item.data()));
};

export const getAssistantSessionMessages = async (
  sessionId: string,
): Promise<AssistantSessionMessage[]> => {
  validateSessionId(sessionId);
  const snapshot = await getDocs(
    query(
      collection(businessDocument('assistantSessions', sessionId), 'messages'),
      orderBy('createdAt', 'asc'),
    ),
  );
  return snapshot.docs.map((item) => {
    const value = item.data();
    if (
      (value.role !== 'user' && value.role !== 'assistant') ||
      typeof value.content !== 'string' ||
      !(value.createdAt instanceof Timestamp)
    ) {
      throw new Error(`Assistant message ${item.id} is invalid`);
    }
    return { id: item.id, role: value.role, content: value.content };
  });
};
