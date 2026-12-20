-- AlterTable
ALTER TABLE "DetalleVenta" ADD COLUMN     "componentes" JSONB;

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "esKit" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ComponenteKit" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "componenteId" TEXT NOT NULL,
    "cantidad" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "ComponenteKit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ComponenteKit_componenteId_idx" ON "ComponenteKit"("componenteId");

-- CreateIndex
CREATE INDEX "ComponenteKit_empresaId_idx" ON "ComponenteKit"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "ComponenteKit_kitId_componenteId_key" ON "ComponenteKit"("kitId", "componenteId");

-- AddForeignKey
ALTER TABLE "ComponenteKit" ADD CONSTRAINT "ComponenteKit_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponenteKit" ADD CONSTRAINT "ComponenteKit_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponenteKit" ADD CONSTRAINT "ComponenteKit_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponenteKit" ADD CONSTRAINT "ComponenteKit_componenteId_fkey" FOREIGN KEY ("componenteId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
