import ReactNativeBlobUtil from 'react-native-blob-util';
import { File, Paths } from 'expo-file-system';
import { hashFile } from './sha256';

type UploadInitResponse = {
  upload_session_id: string;
  upload_endpoint: string;
  signed_upload_token: { payload: string; signature: string };
};

// Initializes the authenticated Drive upload and streams the selected file in chunks.
export async function uploadDriveFile(file: File, apiBaseUrl: string, onProgress: (progress: number) => void) {
  const fileHash = await hashFile(file, (progress) => onProgress(Math.floor(progress * 0.1)));
  const endpoint = `${apiBaseUrl.replace(/\/$/, '')}/bridge/api.v1/upload/init`;
  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_id: createUploadId(),
      filename: file.name,
      size: file.size,
      mime: file.type || 'application/octet-stream',
      file_hash: fileHash,
      type: 'drive',
    }),
  });
  const init = await parseUploadInitResponse(response);
  if (!response.ok || !init.upload_endpoint || !init.signed_upload_token) {
    throw new Error(init.error || `Could not start this upload (${response.status}).`);
  }
  await uploadChunks(file, init, fileHash, onProgress);
}

// Reads the API response and reports malformed or rejected upload sessions.
async function parseUploadInitResponse(response: Response): Promise<UploadInitResponse & { error?: string }> {
  const responseText = await response.text();
  try {
    return responseText ? JSON.parse(responseText) as UploadInitResponse & { error?: string } : {} as UploadInitResponse & { error?: string };
  } catch {
    throw new Error(`Could not read the upload session response (${response.status}).`);
  }
}

// Transfers the file using the signed upload session and reports overall byte progress.
async function uploadChunks(file: File, session: UploadInitResponse, fileHash: string, onProgress: (progress: number) => void) {
  const chunkSize = 5 * 1024 * 1024;
  let uploadedBytes = 0;
  let chunkIndex = 0;
  const temporaryChunkPath = `${Paths.cache.uri}drive-upload-${Date.now()}.chunk`;
  try {
    while (uploadedBytes < file.size) {
      const end = Math.min(uploadedBytes + chunkSize, file.size);
      await ReactNativeBlobUtil.fs.slice(file.uri, temporaryChunkPath, uploadedBytes, end);
      const response = await ReactNativeBlobUtil.fetch('PUT', session.upload_endpoint, {
        'x-upload-session-id': session.upload_session_id,
        'x-file-hash': fileHash,
        'x-upload-token': encodeUploadToken(session.signed_upload_token),
        'x-chunk-index': String(chunkIndex),
        'Content-Range': `bytes ${uploadedBytes}-${end - 1}/${file.size}`,
        'Content-Type': 'application/octet-stream',
      }, ReactNativeBlobUtil.wrap(temporaryChunkPath));
      const responseText = response.data;
      let responseBody: unknown = responseText;
      try { responseBody = responseText ? JSON.parse(responseText) : null; } catch { /* Keep the CDN response text. */ }
      if (response.info().status < 200 || response.info().status >= 300 || (responseBody && typeof responseBody === 'object' && 'success' in responseBody && responseBody.success === false)) {
        const detail = responseBody && typeof responseBody === 'object' && 'error' in responseBody && typeof responseBody.error === 'string' ? responseBody.error : `Upload failed (${response.info().status}).`;
        throw new Error(detail);
      }
      uploadedBytes = end;
      chunkIndex += 1;
      onProgress(10 + Math.floor((uploadedBytes / file.size) * 90));
    }
  } finally {
    await ReactNativeBlobUtil.fs.unlink(temporaryChunkPath).catch(() => undefined);
  }
  onProgress(100);
}

// Encodes the signed CDN token as unpadded URL-safe base64.
function encodeUploadToken(token: UploadInitResponse['signed_upload_token']) {
  const bytes = new TextEncoder().encode(JSON.stringify(token));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    encoded += alphabet[first >> 2];
    encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    if (second !== undefined) encoded += alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    if (third !== undefined) encoded += alphabet[third & 63];
  }
  return encoded;
}

// Generates the client-side ID recorded with this uploaded file.
function createUploadId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
