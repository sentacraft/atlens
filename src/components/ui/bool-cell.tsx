export const BOOL_DOT_CLS = {
  yes: "bg-green-500",
  partial: "bg-amber-400",
  no: "bg-zinc-300",
} as const;

export type BoolDotTone = keyof typeof BOOL_DOT_CLS;

interface BoolCellProps {
  value: boolean | "partial" | undefined;
  yes: string;
  no: string;
  unknown: string;
  partial?: string;
}

export function BoolCell({ value, yes, no, unknown, partial }: BoolCellProps) {
  if (value === undefined) {
    return <>{unknown}</>;
  }
  if (value === "partial") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className={`inline-block h-2 w-2 rounded-full ${BOOL_DOT_CLS.partial}`} />
        {partial ?? "Partial"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-block h-2 w-2 rounded-full ${
          value ? BOOL_DOT_CLS.yes : BOOL_DOT_CLS.no
        }`}
      />
      {value ? yes : no}
    </span>
  );
}
