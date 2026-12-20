-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "detalleCatalogo" TEXT,
ADD COLUMN     "sellos" TEXT[] DEFAULT ARRAY[]::TEXT[];
