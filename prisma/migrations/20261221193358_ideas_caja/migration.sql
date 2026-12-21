-- CreateTable
CREATE TABLE "IdeaCaja" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "productoIds" TEXT[],
    "orden" INTEGER NOT NULL DEFAULT 0,
    "tipo" TEXT NOT NULL,
    "datos" BYTEA NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdeaCaja_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdeaCaja_negocioId_orden_idx" ON "IdeaCaja"("negocioId", "orden");

-- CreateIndex
CREATE INDEX "IdeaCaja_empresaId_idx" ON "IdeaCaja"("empresaId");

-- AddForeignKey
ALTER TABLE "IdeaCaja" ADD CONSTRAINT "IdeaCaja_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdeaCaja" ADD CONSTRAINT "IdeaCaja_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
