export function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

export function safeFilename(title: string): string {
  return String(title).replace(/[\\/:*?"<>|]+/g, '').trim() || 'song';
}

export function saveFile(name: string, data: BlobPart | Blob): boolean {
  try {
    const blob = data instanceof Blob ? data : new Blob([data]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    alert('Не удалось скачать файл: ' + msg);
    return false;
  }
}
