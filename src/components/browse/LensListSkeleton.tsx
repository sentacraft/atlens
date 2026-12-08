import { LENS_GRID_CLS, SKELETON_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";

const bar = (className: string) => <div className={cn("rounded", SKELETON_CLS, className)} />;

function SkeletonCard() {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white max-xs:flex-row">
      <div className={cn("aspect-[3/2] border-b border-zinc-100/80 max-xs:aspect-auto max-xs:w-[145px] max-xs:shrink-0 max-xs:self-stretch max-xs:border-b-0 max-xs:border-r", SKELETON_CLS)} />

      <div className="flex flex-1 flex-col gap-2 p-3 sm:gap-2.5 sm:p-4 max-xs:min-w-0">
        <div className="flex flex-col gap-1">
          {bar("h-3 w-24")}
          <div className="flex min-h-[2.5rem] flex-col justify-center gap-1.5">
            {bar("h-3.5 w-3/4")}
            {bar("h-3.5 w-1/2")}
          </div>
        </div>
        <div className="flex min-h-[20px] gap-1">
          {bar("h-5 w-8 rounded-md")}
          {bar("h-5 w-8 rounded-md")}
        </div>
        <div className="mt-auto flex flex-col gap-2">
          <div className="hidden grid-cols-2 gap-x-3 gap-y-1.5 border-t border-zinc-100 pt-2.5 sm:grid">
            {bar("h-3 w-12")}
            {bar("h-3 w-10 ml-auto")}
            {bar("h-3 w-16")}
            {bar("h-3 w-10 ml-auto")}
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-zinc-100 pt-2 sm:hidden">
            {bar("h-3 w-20")}
            {bar("h-3 w-8")}
          </div>
          <div className="flex items-center gap-2">
            {bar("h-4 w-16 flex-1")}
            {bar("h-9 w-20 rounded-lg")}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The filters, result count and card grid of the browse list, laid out like the real list so it does not shift when that mounts. */
export default function LensListSkeleton() {
  return (
    <>
      <div className="pt-4">
        <div className="hidden flex-col gap-3 sm:flex">
          <div className="flex items-start gap-3">
            <div className="flex flex-1 flex-wrap gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className={cn("h-9 rounded-full", SKELETON_CLS, i === 0 ? "w-12" : "w-24")} />
              ))}
            </div>
            {bar("h-10 w-28 shrink-0 rounded-xl")}
          </div>
          {bar("h-9 w-56 rounded-xl")}
          {bar("h-9 w-56 rounded-xl")}
        </div>

        <div className="flex flex-col gap-3 sm:hidden">
          <div className="flex justify-between gap-3">
            {bar("h-9 w-36 rounded-full")}
            {bar("h-10 w-28 rounded-xl")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {bar("h-10 rounded-xl")}
            {bar("h-10 rounded-xl")}
          </div>
        </div>
      </div>

      <div className="mt-4 mb-2 border-t border-zinc-100 pt-4 sm:mb-3">
        <div className="flex items-center justify-between gap-3">
          {bar("h-4 w-24")}
          {bar("h-9 w-44 rounded-full")}
        </div>
      </div>

      <div className={LENS_GRID_CLS}>
        {Array.from({ length: 12 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    </>
  );
}
