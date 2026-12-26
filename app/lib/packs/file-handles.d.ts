/** OPFS members that the DOM lib does not declare. The first one exists only in a dedicated worker. */
interface FileSystemSyncHandle {
  getSize(): number;
  truncate(size: number): void;
  write(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  flush(): void;
  close(): void;
}

interface FileSystemFileHandle {
  createSyncAccessHandle(): Promise<FileSystemSyncHandle>;
  move(name: string): Promise<void>;
}
