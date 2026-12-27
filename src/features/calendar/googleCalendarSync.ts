import { getAllTrips, saveGoogleCalendarEventId } from './repository';
import { listenCustomers } from '../customers/repository';
import type { Customer } from '../customers/repository';

const calendarEventsUrl = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const eventIdAlphabet = '0123456789abcdefghijklmnopqrstuv';

const encodeEventId = (tripId: string) => {
  const bytes = new TextEncoder().encode(tripId);
  let buffer = 0;
  let bits = 0;
  let result = 'dispatch';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += eventIdAlphabet[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) result += eventIdAlphabet[(buffer << (5 - bits)) & 31];
  return result;
};

const request = async (url: string, token: string, method: string, body?: unknown) => {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Google Calendar request failed (${response.status}): ${details.slice(0, 240)}`,
    );
  }
  return response.json() as Promise<{ id?: string }>;
};

const listManagedEvents = async (accessToken: string) => {
  const events: Array<{ id?: string; extendedProperties?: { private?: Record<string, string> } }> =
    [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({
      privateExtendedProperty: 'dispatchOps=true',
      maxResults: '2500',
    });
    if (pageToken) query.set('pageToken', pageToken);
    const response = await fetch(`${calendarEventsUrl}?${query.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `Google Calendar request failed (${response.status}): ${details.slice(0, 240)}`,
      );
    }
    const result = (await response.json()) as { items?: typeof events; nextPageToken?: string };
    events.push(...(result.items ?? []));
    pageToken = result.nextPageToken;
  } while (pageToken);
  return events;
};

const removeManagedEvent = async (accessToken: string, eventId: string) => {
  const response = await fetch(`${calendarEventsUrl}/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok && response.status !== 404) {
    const details = await response.text();
    throw new Error(
      `Google Calendar request failed (${response.status}): ${details.slice(0, 240)}`,
    );
  }
};

export async function syncTripsToGoogleCalendar(accessToken: string) {
  const trips = await getAllTrips();
  const customers = await new Promise<Customer[]>((resolve, reject) => {
    const unsubscribe = listenCustomers(
      (items) => {
        unsubscribe();
        resolve(items);
      },
      (error) => {
        unsubscribe();
        reject(error);
      },
    );
  });
  const customerNames = new Map(customers.map((customer) => [customer.id, customer.name]));
  let synced = 0;
  for (const trip of trips) {
    const eventId = trip.googleCalendarEventId ?? encodeEventId(trip.id);
    const event = {
      id: eventId,
      summary: `${trip.status === 'cancelled' ? '\u05d1\u05d5\u05d8\u05dc\u05d4: ' : ''}${trip.title}`,
      description: [
        `\u05dc\u05e7\u05d5\u05d7: ${customerNames.get(trip.customerId) ?? trip.customerName ?? '\u05dc\u05e7\u05d5\u05d7 \u05dc\u05d0 \u05d9\u05d3\u05d5\u05e2'}`,
        trip.origin ? `\u05de\u05d5\u05e6\u05d0: ${trip.origin}` : '',
        trip.destination ? `\u05d9\u05e2\u05d3: ${trip.destination}` : '',
        trip.status === 'cancelled'
          ? `\u05e1\u05d8\u05d8\u05d5\u05e1: \u05d1\u05d5\u05d8\u05dc\u05d4${trip.cancellationReason ? ` (${trip.cancellationReason})` : ''}`
          : '',
        trip.notes ?? '',
      ]
        .filter(Boolean)
        .join('\n'),
      ...(trip.origin ? { location: trip.origin } : {}),
      start: { dateTime: trip.startAt.toISOString(), timeZone: 'Asia/Jerusalem' },
      end: { dateTime: trip.endAt.toISOString(), timeZone: 'Asia/Jerusalem' },
      extendedProperties: { private: { dispatchOps: 'true', dispatchOpsTripId: trip.id } },
    };
    const target = `${calendarEventsUrl}/${encodeURIComponent(eventId)}`;
    const { id: ignoredId, ...eventPatch } = event;
    void ignoredId;
    if (trip.googleCalendarEventId) {
      try {
        await request(target, accessToken, 'PATCH', eventPatch);
      } catch (cause) {
        if (!(cause instanceof Error) || !cause.message.includes('(404)')) throw cause;
        try {
          await request(calendarEventsUrl, accessToken, 'POST', event);
        } catch (createCause) {
          if (!(createCause instanceof Error) || !createCause.message.includes('(409)'))
            throw createCause;
          await request(target, accessToken, 'PATCH', eventPatch);
        }
      }
    } else {
      try {
        await request(calendarEventsUrl, accessToken, 'POST', event);
      } catch (cause) {
        if (!(cause instanceof Error) || !cause.message.includes('(409)')) throw cause;
        await request(target, accessToken, 'PATCH', eventPatch);
      }
      await saveGoogleCalendarEventId(trip.id, eventId);
    }
    synced += 1;
  }
  const tripIds = new Set(trips.map((trip) => trip.id));
  const staleEvents = (await listManagedEvents(accessToken)).filter(
    (event) =>
      event.id &&
      event.extendedProperties?.private?.dispatchOpsTripId &&
      !tripIds.has(event.extendedProperties.private.dispatchOpsTripId),
  );
  for (const event of staleEvents) await removeManagedEvent(accessToken, event.id!);
  return synced;
}
