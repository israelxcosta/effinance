import { toast } from 'sonner';
import type { SavedReceipt } from './bridge';

/** Where the receipt went, and why the Google Drive copy is missing when it is. */
export function receiptPlace(saved: SavedReceipt): string {
  return `Comprovantes\\${saved.folder}${saved.drive === 'saved' ? ' e no Google Drive' : ''}`;
}

export function warnReceiptDrive(saved: SavedReceipt): void {
  if (saved.drive === 'off') {
    toast.info('Google Drive não conectado: o comprovante ficou no computador e vai para o Drive quando você conectar (Configurações › Backup).');
  } else if (saved.drive === 'failed') {
    toast.warning(`O Google Drive não recebeu o comprovante agora (${saved.driveError ?? 'erro desconhecido'}). Ele será enviado de novo no próximo backup.`, {
      duration: 10000,
    });
  }
}
