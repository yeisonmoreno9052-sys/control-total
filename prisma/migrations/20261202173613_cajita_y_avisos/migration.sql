-- CreateEnum
CREATE TYPE "TipoMovimientoCajita" AS ENUM ('GUARDAR', 'SACAR');

-- AlterTable
ALTER TABLE "AbonoFactura" ADD COLUMN     "desdeCajita" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MovimientoCaja" ADD COLUMN     "desdeCajita" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OperacionPac" ADD COLUMN     "desdeCajita" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MovimientoCajita" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "tipo" "TipoMovimientoCajita" NOT NULL,
    "valor" INTEGER NOT NULL,
    "nota" TEXT,
    "cajaId" TEXT,
    "usuarioId" TEXT NOT NULL,
    "anulado" BOOLEAN NOT NULL DEFAULT false,
    "anuladoEn" TIMESTAMP(3),
    "anuladoPorId" TEXT,
    "motivoAnulacion" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoCajita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuscripcionAviso" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuscripcionAviso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaveAvisos" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "publica" TEXT NOT NULL,
    "privada" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClaveAvisos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MovimientoCajita_empresaId_idx" ON "MovimientoCajita"("empresaId");

-- CreateIndex
CREATE INDEX "MovimientoCajita_negocioId_creadoEn_idx" ON "MovimientoCajita"("negocioId", "creadoEn");

-- CreateIndex
CREATE INDEX "MovimientoCajita_cajaId_idx" ON "MovimientoCajita"("cajaId");

-- CreateIndex
CREATE UNIQUE INDEX "SuscripcionAviso_endpoint_key" ON "SuscripcionAviso"("endpoint");

-- CreateIndex
CREATE INDEX "SuscripcionAviso_empresaId_idx" ON "SuscripcionAviso"("empresaId");

-- CreateIndex
CREATE INDEX "SuscripcionAviso_usuarioId_idx" ON "SuscripcionAviso"("usuarioId");

-- AddForeignKey
ALTER TABLE "MovimientoCajita" ADD CONSTRAINT "MovimientoCajita_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCajita" ADD CONSTRAINT "MovimientoCajita_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCajita" ADD CONSTRAINT "MovimientoCajita_cajaId_fkey" FOREIGN KEY ("cajaId") REFERENCES "Caja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCajita" ADD CONSTRAINT "MovimientoCajita_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCajita" ADD CONSTRAINT "MovimientoCajita_anuladoPorId_fkey" FOREIGN KEY ("anuladoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuscripcionAviso" ADD CONSTRAINT "SuscripcionAviso_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
