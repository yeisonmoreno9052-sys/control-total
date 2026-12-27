-- CreateEnum
CREATE TYPE "EstadoCuentaMesa" AS ENUM ('ABIERTA', 'COBRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "EstadoLineaCuenta" AS ENUM ('ENVIADA', 'DESPACHADA', 'QUITADA');

-- AlterEnum
ALTER TYPE "CategoriaMovimientoCaja" ADD VALUE 'PROPINA';

-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'MESERO';

-- AlterTable
ALTER TABLE "Categoria" ADD COLUMN     "destino" TEXT;

-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "propinaPorcentaje" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "usaMesas" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Venta" ADD COLUMN     "cuentaMesaId" TEXT,
ADD COLUMN     "mesaNumero" INTEGER,
ADD COLUMN     "meseroId" TEXT;

-- CreateTable
CREATE TABLE "Mesa" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "zona" TEXT NOT NULL DEFAULT '',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mesa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CuentaMesa" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "mesaId" TEXT NOT NULL,
    "estado" "EstadoCuentaMesa" NOT NULL DEFAULT 'ABIERTA',
    "meseroId" TEXT NOT NULL,
    "pidioCuenta" BOOLEAN NOT NULL DEFAULT false,
    "abiertaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cerradaEn" TIMESTAMP(3),

    CONSTRAINT "CuentaMesa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaCuenta" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "cuentaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "precio" INTEGER NOT NULL,
    "nota" TEXT,
    "destino" TEXT,
    "estado" "EstadoLineaCuenta" NOT NULL DEFAULT 'ENVIADA',
    "usuarioId" TEXT NOT NULL,
    "enviadaEn" TIMESTAMP(3),
    "despachadaEn" TIMESTAMP(3),
    "ventaId" TEXT,
    "motivoQuitada" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineaCuenta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Mesa_empresaId_idx" ON "Mesa"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "Mesa_negocioId_numero_key" ON "Mesa"("negocioId", "numero");

-- CreateIndex
CREATE INDEX "CuentaMesa_empresaId_idx" ON "CuentaMesa"("empresaId");

-- CreateIndex
CREATE INDEX "CuentaMesa_negocioId_estado_idx" ON "CuentaMesa"("negocioId", "estado");

-- CreateIndex
CREATE INDEX "CuentaMesa_mesaId_estado_idx" ON "CuentaMesa"("mesaId", "estado");

-- CreateIndex
CREATE INDEX "LineaCuenta_empresaId_idx" ON "LineaCuenta"("empresaId");

-- CreateIndex
CREATE INDEX "LineaCuenta_cuentaId_idx" ON "LineaCuenta"("cuentaId");

-- CreateIndex
CREATE INDEX "LineaCuenta_negocioId_destino_estado_idx" ON "LineaCuenta"("negocioId", "destino", "estado");

-- AddForeignKey
ALTER TABLE "Mesa" ADD CONSTRAINT "Mesa_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mesa" ADD CONSTRAINT "Mesa_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CuentaMesa" ADD CONSTRAINT "CuentaMesa_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CuentaMesa" ADD CONSTRAINT "CuentaMesa_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CuentaMesa" ADD CONSTRAINT "CuentaMesa_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "Mesa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaCuenta" ADD CONSTRAINT "LineaCuenta_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaCuenta" ADD CONSTRAINT "LineaCuenta_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaCuenta" ADD CONSTRAINT "LineaCuenta_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "CuentaMesa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
