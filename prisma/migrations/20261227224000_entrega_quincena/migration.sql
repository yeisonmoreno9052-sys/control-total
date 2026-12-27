-- CreateEnum
CREATE TYPE "EstadoEntrega" AS ENUM ('ENTREGADA', 'RECIBIDA');

-- CreateTable
CREATE TABLE "EntregaQuincena" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "estado" "EstadoEntrega" NOT NULL DEFAULT 'ENTREGADA',
    "entregaId" TEXT NOT NULL,
    "entregaNombre" TEXT NOT NULL,
    "entregadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nota" TEXT,
    "recibeId" TEXT,
    "recibeNombre" TEXT,
    "recibidaEn" TIMESTAMP(3),
    "notaRecibe" TEXT,
    "resumen" JSONB NOT NULL,

    CONSTRAINT "EntregaQuincena_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DetalleEntrega" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "entregaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "unidad" TEXT NOT NULL,
    "esperado" DECIMAL(12,3) NOT NULL,
    "contado" DECIMAL(12,3) NOT NULL,
    "costo" INTEGER NOT NULL,

    CONSTRAINT "DetalleEntrega_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EntregaQuincena_empresaId_idx" ON "EntregaQuincena"("empresaId");

-- CreateIndex
CREATE INDEX "EntregaQuincena_negocioId_entregadaEn_idx" ON "EntregaQuincena"("negocioId", "entregadaEn");

-- CreateIndex
CREATE UNIQUE INDEX "EntregaQuincena_negocioId_numero_key" ON "EntregaQuincena"("negocioId", "numero");

-- CreateIndex
CREATE INDEX "DetalleEntrega_empresaId_idx" ON "DetalleEntrega"("empresaId");

-- CreateIndex
CREATE INDEX "DetalleEntrega_entregaId_idx" ON "DetalleEntrega"("entregaId");

-- AddForeignKey
ALTER TABLE "EntregaQuincena" ADD CONSTRAINT "EntregaQuincena_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaQuincena" ADD CONSTRAINT "EntregaQuincena_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DetalleEntrega" ADD CONSTRAINT "DetalleEntrega_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DetalleEntrega" ADD CONSTRAINT "DetalleEntrega_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DetalleEntrega" ADD CONSTRAINT "DetalleEntrega_entregaId_fkey" FOREIGN KEY ("entregaId") REFERENCES "EntregaQuincena"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

