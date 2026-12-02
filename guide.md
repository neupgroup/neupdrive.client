# Reuse the Neup Drive upload page

This package contains a reusable Expo upload screen, file hashing, and the signed chunk uploader. Import it as `@neup/drive` in Expo applications that have the same `@neup/*` alias configured.

## Requirements

- Expo SDK with `expo-file-system` installed. The file and directory pickers use `File.pickFileAsync` and `Directory.pickDirectoryAsync`.
- React Native, `react-native-safe-area-context`, and `@expo/vector-icons`.
- Neup shared headers available at `@neup/components/ui/header`.
- An authenticated Neup Drive API origin or base path. The app must send its normal Drive session cookies to the API.
- The Next.js application must expose `POST /bridge/api.v1/upload/init` and be configured with its CDN signing private key and upload endpoint.

## Add a route

Wrap the reusable screen in the target application's route. Supply the API base URL, the app's theme tokens, and a back-navigation callback:

```tsx
import { useRouter } from 'expo-router';
import { DriveUploadScreen } from '@neup/drive';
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

`apiBaseUrl` may be an origin such as `https://drive.example.com` or a base path such as `https://example.com/drive`. Leave it empty only when the app and API share the same origin and root path. Keep application-specific navigation, environment variables, and theme values in the route wrapper.

## Upload behavior

The screen lets users select multiple files, image/video media, or a directory. Directory selection is expanded recursively into its files. Each selected item shows its size, source, progress, and completion or failure state. Failed items can be retried.

`drive-upload.ts` hashes each file with `sha256.ts`, then POSTs its file ID, filename, size, MIME type, and SHA-256 hash to `/bridge/api.v1/upload/init` with credentials included. The server authenticates the user and creates the signed upload token with its private key. The app never stores or creates signing keys. The screen then sends 5 MB chunks directly to the returned CDN endpoint with the signed token, upload session ID, hash, chunk index, and `Content-Range` headers.

The upload-init API should only be called by an authenticated user. Do not put the CDN private key in the app, pass it as an environment variable to an Expo bundle, or send it to the client. The API should return only a short-lived signed token scoped to the file path, method, size, content type, and expiration.

## Use the upload service without the screen

An Expo app with its own UI can call the same uploader using an Expo FileSystem `File` instance:

```ts
import { File } from 'expo-file-system';
import { uploadDriveFile } from '@neup/drive';

await uploadDriveFile(
  new File(selectedUri),
  process.env.EXPO_PUBLIC_API_URL ?? '',
  (percent) => setProgress(percent),
);
```

`uploadDriveFile` accepts an optional progress callback as its third parameter. `hashFile` and the streaming `SHA256` implementation are also exported for apps that need the same hash calculation separately.

## Guidance for coding agents

When adding this screen to another Expo app:

1. Check that the app's `@neup/*` alias points to the shared `@neup` package directory and copy or link this package there.
2. Confirm the app has the Expo FileSystem picker support and the shared Neup header component.
3. Add a route wrapper that supplies `apiBaseUrl`, `theme`, and `onBack`; keep those app-specific values out of this package.
4. Confirm the app sends authenticated requests to the correct Drive API base path and that the API origin is reachable from the device.
5. Keep signing private keys server-side. The client only receives and uses the API-issued signed upload token.
6. If picker native modules were newly added to the target app, ask the user to rebuild and reinstall its native app before trying the pickers. JavaScript-only route integration does not itself require a native rebuild.

For a web-only Next.js application, use the browser upload UI and runtime already present in that application; this package's screen and picker controls are React Native/Expo components.
