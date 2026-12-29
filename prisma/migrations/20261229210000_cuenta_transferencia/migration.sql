-- AlterTable
ALTER TABLE "PagoVenta" ADD COLUMN     "cuenta" TEXT;

-- AlterTable
ALTER TABLE "MovimientoCaja" ADD COLUMN     "cuenta" TEXT;

-- CreateIndex
CREATE INDEX "PagoVenta_negocioId_medio_idx" ON "PagoVenta"("negocioId", "medio");

