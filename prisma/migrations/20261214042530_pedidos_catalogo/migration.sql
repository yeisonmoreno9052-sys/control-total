-- CreateEnum
CREATE TYPE "EstadoPedido" AS ENUM ('NUEVO', 'PAGADO', 'ENTREGADO', 'CANCELADO');

-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "consecutivoPedido" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Pedido" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" "EstadoPedido" NOT NULL DEFAULT 'NUEVO',
    "cliente" TEXT,
    "lineas" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "apartadoHasta" TIMESTAMP(3) NOT NULL,
    "ventaId" TEXT,
    "huella" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pedido_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pedido_ventaId_key" ON "Pedido"("ventaId");

-- CreateIndex
CREATE INDEX "Pedido_empresaId_idx" ON "Pedido"("empresaId");

-- CreateIndex
CREATE INDEX "Pedido_negocioId_estado_creadoEn_idx" ON "Pedido"("negocioId", "estado", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "Pedido_negocioId_numero_key" ON "Pedido"("negocioId", "numero");

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
