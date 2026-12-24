-- AlterEnum
ALTER TYPE "MedioPago" ADD VALUE 'ADDI';

-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "aceptaAddi" BOOLEAN NOT NULL DEFAULT false;
