-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "cajaRegalo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "regalo" JSONB;
