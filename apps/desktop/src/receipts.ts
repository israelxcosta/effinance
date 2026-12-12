// Payment receipts (comprovantes) on this computer: Documentos\Effinance\Comprovantes\MM-AAAA, one
// folder per month of the bill's due date. Only PDFs and pictures; names come from the bill, never
// from a path the page sends.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const RECEIPT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Phone photos and bank PDFs fit easily; anything larger is not a receipt. */
export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

export class ReceiptError extends Error {}

const FOLDER = /^(0[1-9]|1[0-2])-\d{4}$/;

/** Month folder of a due date: '2026-12-10' → '12-2026' (Windows forbids "/" in names). */
export function receiptFolder(dueDate: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(dueDate);
  if (!m || !FOLDER.test(`${m[2]}-${m[1]}`)) throw new ReceiptError('Data de vencimento inválida.');
  return `${m[2]}-${m[1]}`;
}

/** Lower-case extension of an allowed receipt type, or an error. */
export function receiptExtension(originalName: string): string {
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(originalName)?.[1]?.toLowerCase();
  if (!ext || !RECEIPT_TYPES[ext]) throw new ReceiptError('Anexe um PDF ou uma imagem (JPG, PNG ou WEBP).');
  return ext;
}

/** Text safe as a Windows file name: no reserved characters, control characters or trailing dots. */
export function safeName(text: string, max = 80): string {
  const cleaned = text
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[. ]+$/, '');
  // Reserved device names (CON, PRN, NUL, COM1…) cannot be files on Windows.
  return !cleaned || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? 'Comprovante' : cleaned;
}

/** "2026-12-10 Conta de Gás.pdf" */
export function receiptFileName(dueDate: string, description: string, ext: string): string {
  return `${dueDate} ${safeName(description)}.${ext}`;
}

/** A name not taken in `dir`: "x.pdf", "x (2).pdf", "x (3).pdf"… */
export function uniqueIn(dir: string, name: string): string {
  if (!existsSync(join(dir, name))) return name;
  const dot = name.lastIndexOf('.');
  for (let i = 2; i < 1000; i++) {
    const candidate = `${name.slice(0, dot)} (${i})${name.slice(dot)}`;
    if (!existsSync(join(dir, candidate))) return candidate;
  }
  throw new ReceiptError('Muitos comprovantes com o mesmo nome.');
}

export interface SavedReceipt {
  folder: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export class LocalReceipts {
  constructor(readonly root: string) {}

  save(input: { bytes: Uint8Array; originalName: string; dueDate: string; description: string }): SavedReceipt {
    if (!(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0) throw new ReceiptError('O arquivo está vazio.');
    if (input.bytes.byteLength > MAX_RECEIPT_BYTES) throw new ReceiptError('O comprovante passa de 15 MB.');
    const ext = receiptExtension(input.originalName);
    const folder = receiptFolder(input.dueDate);
    const dir = join(this.root, folder);
    mkdirSync(dir, { recursive: true });
    const fileName = uniqueIn(dir, receiptFileName(input.dueDate, input.description, ext));
    writeFileSync(join(dir, fileName), input.bytes, { flag: 'wx' });
    return { folder, fileName, mimeType: RECEIPT_TYPES[ext]!, size: input.bytes.byteLength };
  }

  /** Path of a saved receipt, only inside the receipts folder and only of an allowed type. */
  pathOf(folder: string, fileName: string): string {
    if (!FOLDER.test(folder)) throw new ReceiptError('Comprovante inválido.');
    if (fileName !== safeName(fileName, 120) || fileName.includes('..')) throw new ReceiptError('Comprovante inválido.');
    receiptExtension(fileName);
    const path = join(this.root, folder, fileName);
    if (!existsSync(path)) throw new ReceiptError('O arquivo do comprovante não está mais nesta pasta.');
    return path;
  }

  read(folder: string, fileName: string): Uint8Array {
    const path = this.pathOf(folder, fileName);
    if (statSync(path).size > MAX_RECEIPT_BYTES) throw new ReceiptError('O comprovante passa de 15 MB.');
    return new Uint8Array(readFileSync(path));
  }
}

/** What ReceiptSync needs of the store and of the Google Drive client. */
export interface ReceiptSyncDeps {
  store: {
    settings(): { pendingReceipts?: { folder: string; fileName: string }[]; receiptDriveError?: string | null };
    updateSettings(patch: { pendingReceipts?: { folder: string; fileName: string }[]; receiptDriveError?: string | null }): void;
  };
  local: LocalReceipts;
  drive: {
    status(): { connected: boolean };
    uploadFile(path: string[], name: string, mimeType: string, bytes: Uint8Array): Promise<string>;
  };
}

export interface ReceiptSyncStatus {
  /** Receipts waiting to go to the Google Drive. */
  pending: number;
  lastError: string | null;
}

export const DRIVE_RECEIPTS_PATH = ['Effinance', 'Comprovantes']; // same root as the backups (drive.ts)

/**
 * Copies receipts to the Google Drive (Effinance > Comprovantes > MM-AAAA). A receipt that could not
 * go now (no internet, Drive disconnected or refusing) waits in a queue and is sent again on the
 * next backup, when the Drive is connected, or from "Enviar agora".
 */
export class ReceiptSync {
  constructor(private readonly deps: ReceiptSyncDeps) {}

  status(): ReceiptSyncStatus {
    const s = this.deps.store.settings();
    return { pending: s.pendingReceipts?.length ?? 0, lastError: s.receiptDriveError ?? null };
  }

  /** Right after saving one: sends it, or queues it. */
  async upload(saved: { folder: string; fileName: string; mimeType: string }, bytes: Uint8Array): Promise<{ drive: 'saved' | 'off' | 'failed'; driveError: string | null }> {
    if (!this.deps.drive.status().connected) {
      this.enqueue(saved);
      return { drive: 'off', driveError: null };
    }
    try {
      await this.deps.drive.uploadFile([...DRIVE_RECEIPTS_PATH, saved.folder], saved.fileName, saved.mimeType, bytes);
      this.deps.store.updateSettings({ receiptDriveError: null });
      return { drive: 'saved', driveError: null };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.enqueue(saved);
      this.deps.store.updateSettings({ receiptDriveError: error });
      return { drive: 'failed', driveError: error };
    }
  }

  /** Sends the queued receipts (a missing local file leaves the queue: there is nothing to send). */
  async flush(): Promise<ReceiptSyncStatus> {
    if (!this.deps.drive.status().connected) return this.status();
    const queue = [...(this.deps.store.settings().pendingReceipts ?? [])];
    const left: { folder: string; fileName: string }[] = [];
    let lastError: string | null = null;
    for (const item of queue) {
      let bytes: Uint8Array;
      try {
        bytes = this.deps.local.read(item.folder, item.fileName);
      } catch {
        continue;
      }
      try {
        const ext = receiptExtension(item.fileName);
        await this.deps.drive.uploadFile([...DRIVE_RECEIPTS_PATH, item.folder], item.fileName, RECEIPT_TYPES[ext]!, bytes);
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        left.push(item);
      }
    }
    this.deps.store.updateSettings({ pendingReceipts: left, receiptDriveError: lastError });
    return this.status();
  }

  private enqueue(item: { folder: string; fileName: string }) {
    const queue = this.deps.store.settings().pendingReceipts ?? [];
    if (!queue.some((q) => q.folder === item.folder && q.fileName === item.fileName)) {
      this.deps.store.updateSettings({ pendingReceipts: [...queue, { folder: item.folder, fileName: item.fileName }] });
    }
  }
}
