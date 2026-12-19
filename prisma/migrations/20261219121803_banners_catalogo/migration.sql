-- CreateTable
CREATE TABLE "BannerCatalogo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "negocioId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "texto" TEXT,
    "enlace" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "tipo" TEXT NOT NULL,
    "datos" BYTEA NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BannerCatalogo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BannerCatalogo_negocioId_orden_idx" ON "BannerCatalogo"("negocioId", "orden");

-- CreateIndex
CREATE INDEX "BannerCatalogo_empresaId_idx" ON "BannerCatalogo"("empresaId");

-- AddForeignKey
ALTER TABLE "BannerCatalogo" ADD CONSTRAINT "BannerCatalogo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BannerCatalogo" ADD CONSTRAINT "BannerCatalogo_negocioId_fkey" FOREIGN KEY ("negocioId") REFERENCES "Negocio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
