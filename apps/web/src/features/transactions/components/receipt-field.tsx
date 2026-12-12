import { toast } from 'sonner';
import { FileText, Paperclip } from 'lucide-react';
import type { TransactionReceipt } from '@effinance/shared';
import { desktopBridge, type SavedReceipt } from '@/desktop/bridge';

const RECEIPT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';
const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

/** Opens the file picker for a receipt (PDF or picture, up to 15 MB). */
export function pickReceiptFile(onPicked: (file: File) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = RECEIPT_ACCEPT;
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > MAX_RECEIPT_BYTES) {
      toast.error('O comprovante passa de 15 MB.');
      return;
    }
    onPicked(f);
  };
  input.click();
}

/** Desktop app: saves the file in Documentos\Effinance\Comprovantes\MM-AAAA (and the Drive). */
export async function saveReceiptFile(file: File, dueDate: string, description: string): Promise<{ saved: SavedReceipt; receipt: TransactionReceipt }> {
  const saved = await desktopBridge().receipts.save({
    bytes: new Uint8Array(await file.arrayBuffer()),
    originalName: file.name,
    dueDate,
    description,
  });
  return {
    saved,
    receipt: { folder: saved.folder, fileName: saved.fileName, mimeType: saved.mimeType, size: saved.size, inDrive: saved.drive === 'saved' },
  };
}

/** "Anexar comprovante" (dashed) or the chosen file with "Remover". */
export function ReceiptField({ file, onChange, dueDate }: { file: File | null; onChange: (file: File | null) => void; dueDate: string }) {
  return file ? (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted px-3 py-2.5">
      <FileText className="size-5 shrink-0 text-brand-text" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-label font-medium text-fg">{file.name}</p>
        <p className="text-xs text-muted">
          Comprovantes\{dueDate.slice(5, 7)}-{dueDate.slice(0, 4)}
        </p>
      </div>
      <button type="button" onClick={() => onChange(null)} className="text-xs font-semibold text-muted hover:text-danger">
        Remover
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={() => pickReceiptFile(onChange)}
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-3 py-3 text-label font-medium text-muted transition-colors hover:bg-bg-subtle hover:text-fg"
    >
      <Paperclip className="size-4" /> Anexar comprovante
    </button>
  );
}
