-- CreateEnum
CREATE TYPE "EstadoReserva" AS ENUM ('PENDIENTE', 'CONFIRMADA', 'LLEGO', 'NO_VINO', 'CANCELADA');

-- CreateTable
CREATE TABLE "Reserva" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "personas" INTEGER NOT NULL,
    "zona" TEXT NOT NULL DEFAULT '',
    "mesaIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "anticipo" INTEGER NOT NULL DEFAULT 0,
    "referenciaAnticipo" TEXT,
    "nota" TEXT,
    "estado" "EstadoReserva" NOT NULL DEFAULT 'PENDIENTE',
    "creadoPorId" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    "llegoEn" TIMESTAMP(3),
    "cuentaMesaId" TEXT,
    "anticipoUsadoEn" TIMESTAMP(3),
    "confirmacionEnviadaEn" TIMESTAMP(3),
    "recordatorioEnviadoEn" TIMESTAMP(3),

    CONSTRAINT "Reserva_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reserva_empresaId_idx" ON "Reserva"("empresaId");

-- CreateIndex
CREATE INDEX "Reserva_negocioId_fecha_idx" ON "Reserva"("negocioId", "fecha");

-- CreateIndex
CREATE INDEX "Reserva_cuentaMesaId_idx" ON "Reserva"("cuentaMesaId");

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

