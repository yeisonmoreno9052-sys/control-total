// "Varios": lo que se vende sin inventario (tornillos sueltos, cositas de segunda).
//
// Cada negocio tiene un producto escondido "Varios" (esVarios = true, inactivo, sin stock).
// En la caja se escribe qué fue y el valor; la venta queda como cualquier otra (recibo,
// consecutivo, cierre, reportes y utilidad) y el detalle guarda "Varios: tornillos".
// No aparece en inventario, búsquedas ni catálogo: datosDe() lo deja por fuera.
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { exigirNegocioPermitido } from "./inventario";
import type { ProductoCaja } from "./productos";
import { NOMBRE_VARIOS } from "@/lib/ventas/varios";

/** El producto "Varios" del negocio; si no existe, lo crea. */
export async function productoVarios(ctx: Contexto, negocioId: string): Promise<ProductoCaja> {
  exigirNegocioPermitido(ctx, negocioId);
  const campos = {
    id: true, codigo: true, nombre: true, precioVenta: true, porcentajeIva: true, unidad: true, fraccionado: true, stock: true,
  } as const;
  let p = await prisma.producto.findFirst({ where: { empresaId: ctx.empresaId, negocioId, esVarios: true }, select: campos });
  if (!p) {
    const usados = await prisma.producto.findMany({
      where: { negocioId, codigo: { startsWith: "VARIOS" } },
      select: { codigo: true },
    });
    const ocupados = new Set(usados.map((u) => u.codigo));
    let codigo = "VARIOS";
    for (let n = 2; ocupados.has(codigo); n++) codigo = `VARIOS-${n}`;
    try {
      p = await prisma.producto.create({
        data: {
          empresaId: ctx.empresaId,
          negocioId,
          codigo,
          nombre: NOMBRE_VARIOS,
          precioVenta: 0,
          costo: 0,
          porcentajeIva: 0,
          controlaStock: false,
          activo: false,
          esVarios: true,
        },
        select: campos,
      });
    } catch {
      // Dos cajas lo crearon al mismo tiempo: se usa el que quedó.
      p = await prisma.producto.findFirstOrThrow({ where: { empresaId: ctx.empresaId, negocioId, esVarios: true }, select: campos });
    }
  }
  return { ...p, stock: p.stock.toString(), controlaStock: false, fotoUrl: null, presentaciones: [] };
}
