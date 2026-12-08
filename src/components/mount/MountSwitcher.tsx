"use client";

import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useMountParam, useEffectiveMount } from "@/hooks/useMountParam";
import { useMountPreference } from "@/context/MountPreferenceProvider";
import type { Mount } from "@/lib/types";
import { track } from "@/lib/analytics/analytics";
import { toast } from "sonner";
import { MenuPopup, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { browsePath } from "@/lib/url/routes";

const GFX_BETA_NOTICED_KEY = "gfx-beta-noticed";

export default function MountSwitcher() {
  const t = useTranslations("MountSwitcher");
  const router = useRouter();
  const urlMount = useMountParam();
  const effectiveMount = useEffectiveMount();
  const { setPreference } = useMountPreference();

  const options: { value: Mount; label: string; caption: string }[] = [
    { value: "X", label: t("x"), caption: t("xCaption") },
    { value: "G", label: t("gfx"), caption: t("gfxCaption") },
  ];

  const handleValueChange = (value: Mount) => {
    if (value !== effectiveMount) {
      track("mount_switch", { from_mount: effectiveMount, to_mount: value });
    }
    if (value === "G") {
      try {
        if (!localStorage.getItem(GFX_BETA_NOTICED_KEY)) {
          toast(t("gfxBetaNotice"), { duration: 6000 });
          localStorage.setItem(GFX_BETA_NOTICED_KEY, "1");
        }
      } catch {}
    }
    setPreference(value);
    if (urlMount !== null) {
      router.push(browsePath(value));
    }
  };

  return (
    <MenuRoot>
      <MenuTrigger
        aria-label={t("label")}
        className="group flex items-center gap-0.5 -ml-1 sm:-ml-1.5 px-1 py-0.5 sm:px-1.5 rounded-md font-heading font-medium text-sm sm:text-base tracking-tight whitespace-nowrap text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 transition-all outline-none"
      >
        {options.find((opt) => opt.value === effectiveMount)?.label}
        <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5 opacity-60 group-hover:opacity-100 transition-opacity" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-auto min-w-[8.5rem]" title={t("label")}>
        <MenuRadioGroup value={effectiveMount} onValueChange={handleValueChange} aria-label={t("label")}>
          {options.map((opt) => (
            <MenuRadioItem
              key={opt.value}
              value={opt.value}
              className="sm:text-base sm:text-zinc-500 sm:data-checked:bg-zinc-50 sm:data-checked:text-zinc-900"
            >
              <span className="flex flex-col leading-tight">
                <span className="font-medium">{opt.label}</span>
                <span className="text-xs font-normal text-zinc-400 mt-0.5">
                  {opt.caption}
                </span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </MenuRoot>
  );
}
