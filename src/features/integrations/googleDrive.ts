const driveFilesUrl = 'https://www.googleapis.com/drive/v3/files';
const driveFileUploadUrl = 'https://www.googleapis.com/upload/drive/v3/files';

const checkedResponse = async (response: Response) => {
  if (response.ok) return response;
  const detail = await response.text();
  const disabledApiProject = detail.match(
    /Google Drive API has not been used in project ([^ ]+) before or it is disabled/i,
  )?.[1];
  if (response.status === 403 && disabledApiProject) {
    const enableApiUrl = `https://console.cloud.google.com/apis/library/drive.googleapis.com?project=${disabledApiProject}`;
    throw new Error(
      `Google Drive API לא מופעל בפרויקט Google של האפליקציה. יש להפעיל אותו ב-Google Cloud Console ואז לנסות שוב: ${enableApiUrl}`,
    );
  }
  throw new Error(`Google Drive request failed (${response.status}): ${detail.slice(0, 300)}`);
};

export async function uploadLogoToDrive(accessToken: string, base64: string, mimeType: string) {
  const media = await fetch(`data:${mimeType};base64,${base64}`).then((response) =>
    response.blob(),
  );
  const boundary = `dispatch-ops-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const contentType = `multipart/related; boundary=${boundary}`;
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify({ name: 'dispatch-ops-logo', mimeType }),
      `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      media,
      `\r\n--${boundary}--`,
    ],
    { type: contentType },
  );
  const response = await checkedResponse(
    await fetch(`${driveFileUploadUrl}?uploadType=multipart&fields=id,name,mimeType`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': contentType },
      body,
    }),
  );
  const file = (await response.json()) as { id?: unknown };
  if (typeof file.id !== 'string' || !file.id)
    throw new Error('Google Drive did not return a file ID');
  return file.id;
}

export async function getDriveImageDataUrl(accessToken: string, fileId: string) {
  const response = await checkedResponse(
    await fetch(`${driveFilesUrl}/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the logo image from Google Drive'));
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Invalid logo image data'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadPdfToDrive(accessToken: string, pdf: Blob, name: string) {
  const boundary = `dispatch-ops-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const contentType = `multipart/related; boundary=${boundary}`;
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify({ name, mimeType: 'application/pdf' }),
      `\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
      pdf,
      `\r\n--${boundary}--`,
    ],
    { type: contentType },
  );
  const response = await checkedResponse(
    await fetch(`${driveFileUploadUrl}?uploadType=multipart&fields=id,webViewLink`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': contentType },
      body,
    }),
  );
  const file = (await response.json()) as { id?: unknown; webViewLink?: unknown };
  if (typeof file.id !== 'string' || !file.id)
    throw new Error('Google Drive did not return a file ID');
  await checkedResponse(
    await fetch(`${driveFilesUrl}/${encodeURIComponent(file.id)}/permissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    }),
  );
  return typeof file.webViewLink === 'string'
    ? file.webViewLink
    : `https://drive.google.com/file/d/${file.id}/view`;
}
