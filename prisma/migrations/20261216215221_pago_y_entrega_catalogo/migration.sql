-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "catalogoCuentas" JSONB,
ADD COLUMN     "catalogoEnvioNota" TEXT,
ADD COLUMN     "catalogoEnvios" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "catalogoNotaPedido" TEXT,
ADD COLUMN     "catalogoRecoger" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "catalogoTitular" TEXT;

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "ciudad" TEXT,
ADD COLUMN     "direccion" TEXT,
ADD COLUMN     "entrega" TEXT,
ADD COLUMN     "formaPago" TEXT;
