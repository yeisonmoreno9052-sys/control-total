-- Permiso del cajero para escribir el precio de compra (costo) al crear o editar productos.
ALTER TABLE "Usuario" ADD COLUMN "puedePonerCostos" BOOLEAN NOT NULL DEFAULT false;
