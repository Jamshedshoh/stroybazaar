"use client";

import { cx } from "@stroybazaar/ui";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";

/**
 * A table row that opens `details` under itself. `children` are the row's cells; a last cell with the
 * button is added, so the table's head needs one more column and `colSpan` counts it.
 */
export function ExpandableRow({
  children,
  details,
  colSpan,
  label,
}: {
  children: React.ReactNode;
  details: React.ReactNode;
  colSpan: number;
  /** What the button does, for screen readers. */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  const onRowClick = (event: React.MouseEvent) => {
    // Links and the button do their own thing, and selecting text to copy isn't a click.
    if ((event.target as Element).closest("a, button") || window.getSelection()?.toString()) return;
    setOpen((current) => !current);
  };

  return (
    <>
      <tr onClick={onRowClick} className={cx("cursor-pointer hover:bg-stone-50", open && "bg-stone-50")}>
        {children}
        <td className="w-10 py-3 pr-4 text-right align-middle">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={id}
            aria-label={label}
            className="rounded-md p-1 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
          >
            <ChevronDown className={cx("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        </td>
      </tr>
      <tr id={id} hidden={!open} className="bg-stone-50">
        <td colSpan={colSpan} className="px-4 pt-1 pb-5">
          {details}
        </td>
      </tr>
    </>
  );
}
