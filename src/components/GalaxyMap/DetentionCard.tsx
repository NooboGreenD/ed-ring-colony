"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n/I18nContext";
import { systemPageHref } from "@/lib/systemIdentity";
import type { DetentionLayer } from "@/hooks/useDetentionLayer";
export function DetentionCard({ layer }: { layer: DetentionLayer }) {
  const { t, locale } = useI18n();
  const p = layer.selected;
  if (!p) return null;
  return (
    <section
      aria-label={t("detention.title")}
      data-detention-card={p.key}
      style={{
        position: "absolute",
        bottom: 12,
        left: 12,
        zIndex: 12,
        background: "#14101bef",
        border: "1px solid #a87dc0",
        borderRadius: 8,
        padding: 14,
        width: 300,
        maxWidth: "calc(100% - 24px)",
        boxSizing: "border-box",
        pointerEvents: "auto",
        overflowWrap: "anywhere",
      }}
    >
      <button
        type="button"
        aria-label={t("detention.close")}
        onClick={() => layer.select(null)}
        style={{ float: "right", padding: "2px 7px" }}
      >
        ×
      </button>
      <strong style={{ color: "#e4b8fb" }}>▥ {p.name}</strong>
      <p style={{ fontSize: 12 }}>
        {t("detention.system")}: {p.system}
      </p>
      {p.reportedSystem && (
        <p style={{ fontSize: 12, color: "#e9bb79" }}>
          {t("detention.reportedSystem")}
        </p>
      )}
      {p.position && (
        <p style={{ fontSize: 11, color: "#b7bfca" }}>
          {p.position.x.toFixed(2)} / {p.position.y.toFixed(2)} /{" "}
          {p.position.z.toFixed(2)}
        </p>
      )}
      <p style={{ fontSize: 11 }}>
        {t("detention.source")}:{" "}
        {p.historical && p.source === "ED Wiki / EDSM"
          ? t("detention.historicalSource")
          : p.source === "player-report"
            ? t("detention.playerReport")
            : p.source}
      </p>
      {p.observedAt && (
        <p style={{ fontSize: 11 }}>
          {t("detention.observed")}:{" "}
          {new Date(p.observedAt).toLocaleString(locale, { timeZone: "UTC" })}{" "}
          UTC
        </p>
      )}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={!p.position}
          onClick={() => layer.select(p)}
        >
          {t("detention.focus")}
        </button>
        <Link href={systemPageHref(p.system)}>{t("detention.systemLink")}</Link>
      </div>
    </section>
  );
}
