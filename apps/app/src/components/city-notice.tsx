import { MapPinOff } from "lucide-react";

/** Shown where a supplier doesn't serve the buyer's chosen city. */
export function CityNotice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <MapPinOff className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
