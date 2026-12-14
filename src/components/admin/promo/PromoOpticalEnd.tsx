import Image from "next/image";
import { Globe } from "lucide-react";
import AiTag from "@/components/iris/AiTag";
import { SITE } from "@/config/site";
import type { PromoDeck } from "@/lib/promo-collection";
import type { PromoLabels } from "./PromoPoster";
import styles from "./promo-poster.module.css";

const CALLOUT_DOTS = [
  [466, 246],
  [358, 294],
  [626, 304],
  [230, 608],
  [678, 664],
  [402, 756],
  [544, 816],
] as const;

export function PromoOpticalEnd({ catalog, labels }: {
  catalog: PromoDeck["catalog"]; labels: PromoLabels;
}) {
  return <section className={styles.opticalBody}>
    <div className={styles.opticalLayout}>
      <svg className={styles.opticalLines} aria-hidden="true" viewBox="0 0 936 1060" width="936" height="1060" fill="none">
        <path
          d="M442 120v82l24 44M260 236h44l54 58M724 248h-52l-46 56M148 640h46l36-32M770 708h-52l-40-44M316 852h42l44-96M624 930h-46l-34-114"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {CALLOUT_DOTS.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.5" fill="#a1a1aa" />
        ))}
      </svg>
      <h2 className={styles.opticalHost}>
        <Globe className={styles.opticalGlobe} size={84} strokeWidth={1.6} aria-hidden="true" />
        <span>{SITE.host}</span>
      </h2>
      <p className={styles.opticalHostHint}>{labels.opticalHostHint}</p>
      <div className={`${styles.opticalPoint} ${styles.opticalWeight}`}>{labels.opticalWeight}</div>
      <div className={`${styles.opticalPoint} ${styles.opticalCatalog}`}>
        {labels.opticalCatalog}<small>{catalog.brands} {labels.brandUnit} · {catalog.lenses} {labels.lensUnit}</small>
      </div>
      <div className={`${styles.opticalPoint} ${styles.opticalCompare}`}>{labels.opticalCompare}</div>
      <div className={`${styles.opticalPoint} ${styles.opticalThemes}`}>
        {labels.themesTitle}<small>{labels.themesCount.replace("{count}", String(catalog.themes))}</small>
      </div>
      <div className={`${styles.opticalPoint} ${styles.opticalReviews}`}>{labels.opticalReviews}</div>
      <div className={`${styles.opticalPoint} ${styles.opticalMtf}`}>{labels.opticalMtf}</div>
      <div className={`${styles.opticalPoint} ${styles.opticalIris}`}>
        <Image src="/icons/icon-192.png" alt="" width={25} height={25} unoptimized loading="eager" />
        <span>Iris</span><AiTag className={styles.opticalAiTag} /><span>{labels.irisHelpEditorial}</span>
      </div>
    </div>
  </section>;
}
