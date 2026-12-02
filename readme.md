# Neup Drive Upload SDK

One SDK repository for Neup Drive uploads across application stacks. Platform implementations live in separate directories and share the same authenticated upload API and CDN signing flow.

## Repository layout

- `expo/` contains the React Native upload screen, Expo file and folder pickers, SHA-256 hashing, and chunked CDN uploader.
- `nextjs/` contains the browser upload component and its browser runtime, including queue persistence, BLAKE3 hashing, and chunked upload.
- `package.json` describes each supported platform's entry point and runtime requirements under `sdkPlatforms`.
- `cleanup.sh` removes generated dependency, build, and cache directories from this SDK checkout.

## Expo integration

Install the SDK in an Expo application and make the package available as `@neup/drive`. The Expo application should already have Expo FileSystem, React Native Safe Area Context, Expo Vector Icons, and the shared Neup headers installed.

```tsx
import { useRouter } from 'expo-router';
import { DriveUploadScreen } from '@neup/drive/expo';
import { theme } from '@/constants/theme';

export default function UploadRoute() {
  const router = useRouter();
  const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL ?? '';

  return (
    <DriveUploadScreen
      apiBaseUrl={apiBaseUrl}
      onBack={() => router.back()}
      theme={theme}
    />
  );
}
```

The `theme` must provide the color and radius tokens in `DriveUploadTheme`. The API base URL can be the origin or an origin plus the application's base path. The screen supports regular files, image/video media, and recursive folder selection. It shows selected files, upload progress, completion, and errors. Apps that need only the uploader can call `uploadDriveFile` from `@neup/drive/expo` with an Expo FileSystem `File`, the same API base URL, and a progress callback.

## Next.js integration

Use the client component and provide the signed-in account ID. The account ID is sent as a request hint; the API must still authenticate the session itself.

```tsx
'use client';

import { Upload } from '@neup/drive/nextjs';

export function DriveUpload({ accountId }: { accountId: string }) {
  return (
    <Upload
      accountId={accountId}
      apiBasePath={process.env.NEXT_PUBLIC_APP_BASEPATH ?? ''}
      destination={{ kind: 'drive', path: '' }}
    />
  );
}
```

The component also accepts a `webdisk` destination, accepted MIME types, maximum file size, a custom init endpoint, title and description, and completion/error callbacks. See `nextjs/Upload.tsx` for the complete prop types.

## Upload protocol and key handling

Both clients initialize uploads through the authenticated Next.js `/bridge/api.v1/upload/init` route. They send file metadata and a client-computed content hash. The server validates the session and creates a short-lived upload token using its private signing key. The client receives that token and sends file chunks directly to the configured CDN endpoint.

The SDK contains no CDN signing private key and must never be configured with one. Keep the private key and key ID configuration on the server. The API should scope each signed token to the destination path, HTTP method, content type, maximum size, and expiration, then record and verify the completed upload through the existing callback flow.

## Adding another platform

Add a directory for that platform with its uploader implementation, then add its entry point and dependencies under `sdkPlatforms` in `package.json`. The cleanup script reads this list, so newly added platforms become selectable without changing the script. For example, after adding a `vite/` implementation and its package metadata, consumers can run `./cleanup.sh usage=vite`. Reuse the API initialization contract and CDN chunk headers; do not duplicate signing secrets or introduce client-side key generation. Document platform prerequisites, install steps, route integration, authentication, and native rebuild requirements in this README.

## Instructions for coding agents

When implementing or updating an integration in another application:

1. Read that application's deepest `rules.md` and use the platform directory here (`expo/` or `nextjs/`) that matches the host.
2. Keep app-specific routing, theme, API origin, and account/session lookup in a small host-app adapter.
3. Use the API-issued token for CDN requests. Never place private signing material in the client bundle or mobile app.
4. Preserve authenticated upload initialization, content hashing, chunk indexes, `Content-Range`, upload-session ID, and per-file progress/error handling.
5. For Expo, check whether picker native modules are already installed. If adding a native module, provide the app owner the rebuild and reinstall command; do not build the device app autonomously.
6. Update this README when changing public exports, API requirements, supported platforms, or integration steps.

## Cleanup

Run `./cleanup.sh usage=<platform>` from any working directory to keep one platform implementation and remove the other configured implementations and generated artifacts. Supported values are the platform names listed under `sdkPlatforms` in `package.json`; currently these are `expo` and `nextjs`. This operation is destructive to the removed platform folders. For example, run `./cleanup.sh usage=expo` to retain the Expo SDK.
