"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n/I18nContext";
import type { DetentionLayer } from "@/hooks/useDetentionLayer";
import { systemPageHref } from "@/lib/systemIdentity";
export function AtlasDetentionPanel({ layer }: { layer: DetentionLayer }) {
  const { t } = useI18n();
  const mapped = layer.facilities.filter((p) => p.position).length;
  return (
    <section
      className="atlas-section detention-panel"
      aria-label={t("detention.title")}
    >
      <h3>▥ {t("detention.title")}</h3>
      <label
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <input
          type="checkbox"
          checked={layer.visible}
          onChange={(e) => layer.setVisible(e.target.checked)}
        />
        {t("detention.show")}
      </label>
      <p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
        {t("detention.coverage")}
      </p>
      <input
        className="input"
        style={{ width: "100%", boxSizing: "border-box", marginBottom: 8 }}
        aria-label={t("detention.search")}
        placeholder={t("detention.search")}
        value={layer.query}
        onChange={(e) => layer.setQuery(e.target.value)}
      />
      <select
        className="input"
        style={{ width: "100%", marginBottom: 8 }}
        aria-label={t("detention.all")}
        value={layer.era}
        onChange={(e) => layer.setEra(e.target.value as typeof layer.era)}
      >
        <option value="all">{t("detention.all")}</option>
        <option value="historical">{t("detention.historical")}</option>
        <option value="additional">{t("detention.additional")}</option>
      </select>
      <button
        className="btn"
        type="button"
        onClick={layer.refresh}
        disabled={layer.status === "loading"}
      >
        {t("detention.refresh")}
      </button>
      {layer.status === "loading" && (
        <p role="status">{t("detention.loading")}</p>
      )}
      {layer.status === "error" && <p role="alert">{t("detention.error")}</p>}
      {layer.status === "ready" && layer.catalogue.directory !== "ready" && (
        <p role="status" style={{ fontSize: 12, color: "#e9bb79" }}>
          {t("detention.limited")}
        </p>
      )}
      <p role="status">
        {t("detention.count", { mapped, total: layer.facilities.length })}
      </p>
      {layer.status === "ready" && layer.facilities.length === 0 && (
        <p>{t("detention.empty")}</p>
      )}
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
        {layer.facilities.map((p) => (
          <li
            key={p.key}
            data-detention-key={p.key}
            style={{
              border: `1px solid ${layer.selected?.key === p.key ? "#d49bea" : "#39404b"}`,
              borderRadius: 6,
              padding: 10,
              overflowWrap: "anywhere",
            }}
          >
            <button
              type="button"
              className="atlas-link-btn"
              style={{ textAlign: "left", fontWeight: 700, color: "#ddb5ef" }}
              onClick={() => layer.select(p)}
              aria-label={`${t("detention.focus")}: ${p.name}`}
              disabled={!p.position}
            >
              {p.name}
            </button>
            <div style={{ fontSize: 12, marginTop: 5 }}>{p.system}</div>
            <div style={{ fontSize: 10, color: "#a6aeba", marginTop: 5 }}>
              {p.historical
                ? t("detention.historical")
                : t("detention.additional")}{" "}
              ·{" "}
              {p.source === "player-report"
                ? t("detention.playerReport")
                : p.source}
            </div>
            {p.reportedSystem && (
              <div style={{ fontSize: 11, color: "#e9bb79", marginTop: 5 }}>
                {t("detention.reportedSystem")}
              </div>
            )}
            {!p.position && (
              <div style={{ fontSize: 11, color: "#e9bb79" }}>
                {t("detention.noCoords")}
              </div>
            )}
            <Link href={systemPageHref(p.system)} style={{ fontSize: 11 }}>
              {t("detention.systemLink")}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
