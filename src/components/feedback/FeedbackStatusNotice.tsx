"use client";

import { useTranslations } from "next-intl";
import type { FeedbackController } from "@/lib/feedback/use-feedback";

export default function FeedbackStatusNotice({ feedback }: { feedback: FeedbackController }) {
  const t = useTranslations("Feedback");
  if (feedback.failed) {return <p role="alert" className="text-xs text-red-600">{t("error")}</p>;}
  if (feedback.validation === "contentRequired") {return <p role="alert" className="text-xs text-red-600">{t("contentRequired")}</p>;}
  return null;
}
