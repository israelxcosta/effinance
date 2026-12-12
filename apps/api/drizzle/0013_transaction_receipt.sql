-- 0013: where the desktop app saved a payment receipt (Documentos\Effinance\Comprovantes\MM-AAAA):
-- folder + file name, validated by the API (transactionReceiptSchema). The file never reaches the
-- database. Re-runnable.
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "receipt" jsonb;
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "transactions_receipt_chk";
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_receipt_chk" CHECK ("transactions"."receipt" is null or jsonb_typeof("transactions"."receipt") = 'object');
