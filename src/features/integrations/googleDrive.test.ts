import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadLogoToDrive } from './googleDrive';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Google Drive errors', () => {
  it('explains how to enable Drive API when the API is disabled', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('logo data'))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: {
                code: 403,
                message:
                  'Google Drive API has not been used in project 765402192991 before or it is disabled.',
              },
            }),
            { status: 403 },
          ),
        ),
    );

    await expect(uploadLogoToDrive('token', 'aGVsbG8=', 'image/png')).rejects.toThrow(
      'https://console.cloud.google.com/apis/library/drive.googleapis.com?project=765402192991',
    );
  });

  it('sends logo metadata and image bytes as multipart/related', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('logo bytes'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'logo-id' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(uploadLogoToDrive('token', 'bG9nbw==', 'image/png')).resolves.toBe('logo-id');

    const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toContain('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart');
    const requestHeaders = new Headers(options.headers);
    expect(requestHeaders.get('Authorization')).toBe('Bearer token');
    expect(requestHeaders.get('Content-Type')).toMatch(/^multipart\/related; boundary=/);

    const requestBody = await (options.body as Blob).text();
    expect(requestBody).toContain('Content-Type: application/json; charset=UTF-8');
    expect(requestBody).toContain('"name":"dispatch-ops-logo"');
    expect(requestBody).toContain('Content-Type: image/png');
    expect(requestBody).toContain('logo bytes');
  });
});
