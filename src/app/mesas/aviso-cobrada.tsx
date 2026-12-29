"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";

/** Al volver de cobrar una mesa: "Mesa 7 cobrada. Ya quedó libre." por unos segundos. */
export function AvisoCobrada({ mesa }: { mesa: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    window.history.replaceState(null, "", "/mesas");
    const t = setTimeout(() => setVisible(false), 5000);
    return () => clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-foreground px-5 py-4 text-base font-semibold text-background shadow-xl"
    >
      <CheckCircle2 className="size-5 shrink-0 text-emerald-400" /> Mesa {mesa} cobrada. Ya quedó libre.
    </div>
  );
}
