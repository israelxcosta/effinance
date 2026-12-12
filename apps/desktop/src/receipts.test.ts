import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalReceipts, MAX_RECEIPT_BYTES, ReceiptError, ReceiptSync, receiptExtension, receiptFileName, receiptFolder, safeName } from './receipts';

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

describe('receipts', () => {
  it('uses the month of the due date as the folder (MM-AAAA)', () => {
    expect(receiptFolder('2026-12-10')).toBe('12-2026');
    expect(() => receiptFolder('2026-13-01')).toThrow(ReceiptError);
    expect(() => receiptFolder('../2026-12-10')).toThrow(ReceiptError);
  });

  it('accepts only PDFs and pictures', () => {
    expect(receiptExtension('boleto.PDF')).toBe('pdf');
    expect(receiptExtension('foto.jpeg')).toBe('jpeg');
    for (const bad of ['virus.exe', 'x.pdf.exe', 'script.js', 'sem-extensao', 'a.html']) {
      expect(() => receiptExtension(bad)).toThrow(ReceiptError);
    }
  });

  it('builds Windows-safe names from the bill', () => {
    expect(receiptFileName('2026-12-10', 'Conta de Gás', 'pdf')).toBe('2026-12-10 Conta de Gás.pdf');
    expect(safeName('..\\..\\Windows/System32:evil?')).toBe('.. .. Windows System32 evil');
    expect(safeName('CON')).toBe('Comprovante');
    expect(safeName('   ')).toBe('Comprovante');
    expect(safeName('fim com ponto...')).toBe('fim com ponto');
  });

  it('saves into Comprovantes/MM-AAAA without overwriting, and opens only files inside it', () => {
    const root = mkdtempSync(join(tmpdir(), 'receipts-'));
    const receipts = new LocalReceipts(root);
    const a = receipts.save({ bytes: pdf, originalName: 'boleto.pdf', dueDate: '2026-12-10', description: 'Conta de Gás' });
    const b = receipts.save({ bytes: pdf, originalName: 'outro.pdf', dueDate: '2026-12-10', description: 'Conta de Gás' });
    expect(a).toMatchObject({ folder: '12-2026', fileName: '2026-12-10 Conta de Gás.pdf', mimeType: 'application/pdf', size: 5 });
    expect(b.fileName).toBe('2026-12-10 Conta de Gás (2).pdf');
    expect(readFileSync(join(root, '12-2026', a.fileName))).toEqual(Buffer.from(pdf));
    expect(receipts.pathOf('12-2026', a.fileName)).toBe(join(root, '12-2026', a.fileName));

    // Never a path outside the folder, another type, or a missing file.
    writeFileSync(join(root, 'segredo.pdf'), 'x');
    expect(() => receipts.pathOf('..', 'segredo.pdf')).toThrow(ReceiptError);
    expect(() => receipts.pathOf('12-2026', '../segredo.pdf')).toThrow(ReceiptError);
    expect(() => receipts.pathOf('12-2026', '..\\segredo.pdf')).toThrow(ReceiptError);
    expect(() => receipts.pathOf('12-2026', 'programa.exe')).toThrow(ReceiptError);
    expect(() => receipts.pathOf('12-2026', 'nao-existe.pdf')).toThrow(ReceiptError);
  });

  it('refuses empty or oversized files', () => {
    const receipts = new LocalReceipts(mkdtempSync(join(tmpdir(), 'receipts-')));
    const base = { originalName: 'a.pdf', dueDate: '2026-12-10', description: 'x' };
    expect(() => receipts.save({ ...base, bytes: new Uint8Array() })).toThrow(ReceiptError);
    expect(() => receipts.save({ ...base, bytes: new Uint8Array(MAX_RECEIPT_BYTES + 1) })).toThrow(ReceiptError);
  });

  it('queues receipts the Drive did not get and sends them later', async () => {
    const root = mkdtempSync(join(tmpdir(), 'receipts-'));
    const local = new LocalReceipts(root);
    let settings: { pendingReceipts?: { folder: string; fileName: string }[]; receiptDriveError?: string | null } = {};
    const store = { settings: () => settings, updateSettings: (p: typeof settings) => void (settings = { ...settings, ...p }) };
    const uploaded: string[] = [];
    let connected = false;
    let failing = false;
    const drive = {
      status: () => ({ connected }),
      uploadFile: async (path: string[], name: string) => {
        if (failing) throw new Error('O Google Drive respondeu com erro (403).');
        uploaded.push(`${path.join('/')}/${name}`);
        return 'id';
      },
    };
    const sync = new ReceiptSync({ store, local, drive });
    const save = (description: string) => {
      const saved = local.save({ bytes: pdf, originalName: 'a.pdf', dueDate: '2026-12-10', description });
      return sync.upload(saved, pdf);
    };

    // Drive not connected: kept on the computer, queued.
    expect(await save('Gás')).toEqual({ drive: 'off', driveError: null });
    // Connected but refusing: queued with the reason.
    connected = true;
    failing = true;
    expect(await save('Água')).toEqual({ drive: 'failed', driveError: 'O Google Drive respondeu com erro (403).' });
    expect(sync.status()).toEqual({ pending: 2, lastError: 'O Google Drive respondeu com erro (403).' });

    // Back online: "Enviar agora" / next backup sends both, in Effinance/Comprovantes/12-2026.
    failing = false;
    expect(await sync.flush()).toEqual({ pending: 0, lastError: null });
    expect(uploaded).toEqual(['Effinance/Comprovantes/12-2026/2026-12-10 Gás.pdf', 'Effinance/Comprovantes/12-2026/2026-12-10 Água.pdf']);
    expect(await save('Luz')).toEqual({ drive: 'saved', driveError: null });
    expect(sync.status().pending).toBe(0);
  });
});
