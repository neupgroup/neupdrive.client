import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { Directory, File } from 'expo-file-system';
import { uploadDriveFile } from './drive-upload';

type UploadSource = 'file' | 'media' | 'folder';
type SelectedFile = { name: string; size: number | null; uri: string; source: UploadSource; progress: number; status: 'ready' | 'uploading' | 'uploaded' | 'failed'; error?: string };
export type DriveUploadTheme = { colors: { forest: string; lime: string; sage: string; sagePale: string; background: string; surface: string; ink: string; muted: string; line: string; blue: string; red: string }; radius: { sm: number; md: number; pill: number } };

export type DriveUploadScreenProps = { apiBaseUrl: string; onBack: () => void; theme: DriveUploadTheme };

// Presents file, media, and folder selection along with the current selection list.
export function DriveUploadScreen({ apiBaseUrl, onBack, theme }: DriveUploadScreenProps) {
  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(0);
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [choosing, setChoosing] = useState<UploadSource | null>(null);
  const [uploading, setUploading] = useState(false);
  const styles = useMemo(() => createStyles(theme), [theme]);

  // Opens the system file picker for regular files or media and adds the results.
  async function chooseFiles(source: 'file' | 'media') {
    setChoosing(source);
    try {
      const result = await File.pickFileAsync({ multipleFiles: true, ...(source === 'media' ? { mimeTypes: ['image/*', 'video/*'] } : {}) });
      if (!result.canceled) {
        setFiles((current) => mergeSelectedFiles(current, result.result.map((file) => ({ name: file.name, size: file.size, uri: file.uri, source, progress: 0, status: 'ready' as const }))));
      }
    } catch {
      Alert.alert('Could not choose files', 'Please try choosing your files again.');
    } finally {
      setChoosing(null);
    }
  }

  // Opens the system folder picker and collects files throughout the chosen folder.
  async function chooseFolder() {
    setChoosing('folder');
    try {
      const directory = await Directory.pickDirectoryAsync();
      const folderFiles = await listFolderFiles(directory);
      setFiles((current) => mergeSelectedFiles(current, folderFiles.map((file) => ({ name: file.name, size: file.size, uri: file.uri, source: 'folder', progress: 0, status: 'ready' as const }))));
      if (!folderFiles.length) Alert.alert('Folder is empty', 'The selected folder does not contain any files.');
    } catch {
      Alert.alert('Could not choose folder', 'Please try choosing your folder again.');
    } finally {
      setChoosing(null);
    }
  }

  // Uploads each pending file and leaves per-file progress and failures visible.
  async function uploadSelectedFiles() {
    const pendingFiles = files.filter((file) => file.status === 'ready' || file.status === 'failed');
    if (!pendingFiles.length) return;
    setUploading(true);
    for (const file of pendingFiles) {
      setFiles((current) => current.map((item) => item.uri === file.uri ? { ...item, status: 'uploading', progress: 0, error: undefined } : item));
      try {
        await uploadDriveFile(new File(file.uri), apiBaseUrl, (progress) => {
          setFiles((current) => current.map((item) => item.uri === file.uri ? { ...item, progress } : item));
        });
        setFiles((current) => current.map((item) => item.uri === file.uri ? { ...item, status: 'uploaded', progress: 100 } : item));
      } catch (uploadError) {
        const message = uploadError instanceof Error ? uploadError.message : 'Upload failed. Please try again.';
        setFiles((current) => current.map((item) => item.uri === file.uri ? { ...item, status: 'failed', error: message } : item));
      }
    }
    setUploading(false);
  }

  return <SafeAreaView style={styles.safe}>
    <Animated.ScrollView onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16} contentContainerStyle={styles.content}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={styles.staticHeader}><View style={styles.headerCopy}><Text style={styles.title}>Upload to Drive</Text><Text style={styles.description}>Choose files, photos, videos, or a folder to add to your Drive.</Text></View></HeaderStatic>
      <View style={styles.choicesCard}>
        <UploadChoice icon="file-plus" title="Upload files" description="Choose documents and other files" onPress={() => void chooseFiles('file')} loading={choosing === 'file'} disabled={choosing !== null || uploading} styles={styles} theme={theme} />
        <UploadChoice icon="image" title="Upload media" description="Choose photos and videos" onPress={() => void chooseFiles('media')} loading={choosing === 'media'} disabled={choosing !== null || uploading} styles={styles} theme={theme} />
        <UploadChoice icon="folder" title="Upload folder" description="Choose a folder and include its files" onPress={() => void chooseFolder()} loading={choosing === 'folder'} disabled={choosing !== null || uploading} last styles={styles} theme={theme} />
      </View>
      {files.length ? <View style={styles.fileSection}><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Selected files</Text><Text style={styles.count}>{files.length}</Text></View><View style={styles.fileList}>{files.map((file, index) => <View key={`${file.uri}-${index}`} style={[styles.fileRow, index === files.length - 1 && styles.lastRow]}><View style={styles.fileIcon}><Feather name={getFileIcon(file)} size={17} color={theme.colors.forest} /></View><View style={styles.fileCopy}><Text numberOfLines={1} style={styles.fileName}>{file.name}</Text><Text style={[styles.fileMeta, file.status === 'failed' && styles.errorText]}>{getStatusLabel(file)}{file.error ? ` · ${file.error}` : ` · ${formatFileSize(file.size)} · ${getSourceLabel(file.source)}`}</Text>{file.status === 'uploading' ? <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${file.progress}%` }]} /></View> : null}</View>{file.status === 'uploaded' ? <Feather name="check-circle" size={18} color={theme.colors.forest} /> : file.status === 'uploading' ? <Text style={styles.progressLabel}>{file.progress}%</Text> : <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} disabled={uploading} onPress={() => setFiles((current) => current.filter((item) => item.uri !== file.uri))} style={styles.removeButton}><Feather name="x" size={16} color={theme.colors.muted} /></Pressable>}</View>)}</View><Pressable accessibilityRole="button" onPress={() => void uploadSelectedFiles()} disabled={uploading || !files.some((file) => file.status === 'ready' || file.status === 'failed')} style={[styles.uploadButton, (uploading || !files.some((file) => file.status === 'ready' || file.status === 'failed')) && styles.uploadButtonDisabled]}>{uploading ? <ActivityIndicator color={theme.colors.forest} /> : <Feather name="upload-cloud" size={17} color={theme.colors.forest} />}<Text style={styles.uploadButtonLabel}>{uploading ? 'Uploading files…' : 'Upload files'}</Text></Pressable></View> : null}
    </Animated.ScrollView>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><View style={styles.floatingHeader}><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.backButton}><Feather name="arrow-left" size={17} color={theme.colors.forest} /></Pressable><Text numberOfLines={1} style={styles.floatingTitle}>Upload to Drive</Text></View></HeaderFloating>
  </SafeAreaView>;
}

// Renders one selectable upload source as a row in the stacked card.
function UploadChoice({ icon, title, description, onPress, loading, disabled, last = false, styles, theme }: { icon: ComponentProps<typeof Feather>['name']; title: string; description: string; onPress: () => void; loading: boolean; disabled: boolean; last?: boolean; styles: ReturnType<typeof createStyles>; theme: DriveUploadTheme }) {
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.choiceRow, last && styles.lastRow]}><View style={styles.choiceIcon}><Feather name={icon} size={17} color={theme.colors.forest} /></View><View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{title}</Text><Text style={styles.choiceDescription}>{description}</Text></View>{loading ? <ActivityIndicator color={theme.colors.blue} /> : <Feather name="chevron-right" size={18} color={theme.colors.sage} />}</Pressable>;
}

// Recursively collects regular files from a selected folder and nested folders.
async function listFolderFiles(directory: Directory): Promise<File[]> {
  const entries = directory.list();
  const files = entries.filter((entry): entry is File => entry instanceof File);
  const childDirectories = entries.filter((entry): entry is Directory => entry instanceof Directory);
  const nestedFiles = await Promise.all(childDirectories.map((child) => listFolderFiles(child)));
  return files.concat(...nestedFiles);
}

// Adds newly picked files while avoiding duplicate device URIs.
function mergeSelectedFiles(current: SelectedFile[], incoming: SelectedFile[]) {
  const selected = new Map(current.map((file) => [file.uri, file]));
  incoming.forEach((file) => selected.set(file.uri, file));
  return Array.from(selected.values());
}

// Chooses an icon for the selected file type.
function getFileIcon(file: SelectedFile): ComponentProps<typeof Feather>['name'] {
  if (file.source === 'media') return 'image';
  if (file.source === 'folder') return 'file-text';
  return 'file';
}

// Names the selection source shown under each selected file.
function getSourceLabel(source: UploadSource) {
  return source === 'media' ? 'Photo or video' : source === 'folder' ? 'Folder' : 'File';
}

// Converts an upload state into concise text for the selected-file row.
function getStatusLabel(file: SelectedFile) {
  if (file.status === 'uploaded') return 'Uploaded';
  if (file.status === 'uploading') return 'Uploading';
  if (file.status === 'failed') return 'Upload failed';
  return 'Ready';
}

// Formats the size of a selected file for the list.
function formatFileSize(size: number | null) {
  if (size == null) return 'Size unavailable';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// Creates upload page styles from the host application's theme tokens.
function createStyles(theme: DriveUploadTheme) {
  return StyleSheet.create({ safe: { flex: 1, backgroundColor: theme.colors.background }, content: { paddingHorizontal: 20, paddingBottom: 28, gap: 18 }, staticHeader: { paddingTop: 10, paddingHorizontal: 0, paddingBottom: 4 }, headerCopy: { gap: 3 }, title: { color: theme.colors.forest, fontSize: 25, fontWeight: '800' }, description: { color: theme.colors.muted, fontSize: 12, lineHeight: 18 }, floatingHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 }, backButton: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' }, floatingTitle: { color: theme.colors.forest, fontSize: 18, fontWeight: '800' }, choicesCard: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.line, overflow: 'hidden' }, choiceRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.line }, lastRow: { borderBottomWidth: 0 }, choiceIcon: { width: 42, height: 42, borderRadius: theme.radius.sm, backgroundColor: theme.colors.sagePale, alignItems: 'center', justifyContent: 'center' }, choiceCopy: { flex: 1, gap: 4 }, choiceTitle: { color: theme.colors.forest, fontSize: 13, fontWeight: '800' }, choiceDescription: { color: theme.colors.muted, fontSize: 11 }, fileSection: { gap: 10 }, sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 }, sectionTitle: { color: theme.colors.forest, fontSize: 17, fontWeight: '800' }, count: { color: theme.colors.muted, fontSize: 11, fontWeight: '700' }, fileList: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.line, overflow: 'hidden' }, fileRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, borderBottomWidth: 1, borderBottomColor: theme.colors.line }, fileIcon: { width: 40, height: 40, borderRadius: theme.radius.sm, backgroundColor: theme.colors.sagePale, alignItems: 'center', justifyContent: 'center' }, fileCopy: { flex: 1, gap: 4 }, fileName: { color: theme.colors.ink, fontSize: 13, fontWeight: '700' }, fileMeta: { color: theme.colors.muted, fontSize: 10 }, errorText: { color: theme.colors.red }, progressTrack: { height: 3, backgroundColor: theme.colors.line, borderRadius: theme.radius.pill, overflow: 'hidden', marginTop: 2 }, progressFill: { height: '100%', backgroundColor: theme.colors.blue }, progressLabel: { color: theme.colors.muted, fontSize: 10, fontWeight: '700' }, uploadButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: theme.colors.lime, borderRadius: theme.radius.md }, uploadButtonDisabled: { opacity: 0.55 }, uploadButtonLabel: { color: theme.colors.forest, fontSize: 13, fontWeight: '800' }, removeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' } });
}
