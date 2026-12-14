export default function CatalogoNoDisponible() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#faf8f3] px-6 text-center text-[#1b1915]">
      <p className="text-[10.5px] font-medium tracking-[0.22em] text-[#8f6420] uppercase">Catálogo en línea</p>
      <h1 className="font-[family-name:var(--ct-serif)] text-[34px] leading-tight font-medium text-balance">
        Este catálogo no está <i className="text-[#8f6420]">disponible</i>
      </h1>
      <span className="h-px w-12 bg-[#8f6420]/60" aria-hidden="true" />
      <p className="max-w-sm text-sm leading-relaxed text-[#6b6458]">
        Puede que el link esté mal escrito o que la tienda lo haya apagado por un momento. Pídele a la tienda el link otra vez.
      </p>
    </main>
  );
}
