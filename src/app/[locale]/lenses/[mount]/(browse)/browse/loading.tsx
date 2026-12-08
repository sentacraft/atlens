import LensListSkeleton from "@/components/browse/LensListSkeleton";
import { LENS_INDEX_SHELL_CLS, SECTION_TOP_CLS, SKELETON_CLS } from "@/config/ui-tokens";
import { cn } from "@/lib/utils";

const bar = (className: string) => <div className={cn("rounded", SKELETON_CLS, className)} />;

// The route's loading state has no params, so the tabs are generic; the page itself renders the real ones.
export default function LensesLoading() {
  return (
    <div className={cn(LENS_INDEX_SHELL_CLS, SECTION_TOP_CLS, "flex flex-col pb-[max(6rem,calc(var(--compare-bar-height,0px)+2rem))]")} aria-busy="true">
      <div className="flex gap-6 border-b border-zinc-200 pb-3">
        {bar("h-5 w-24")}
        {bar("h-5 w-40")}
      </div>
      <LensListSkeleton />
    </div>
  );
}
