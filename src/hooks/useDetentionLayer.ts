"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  filterDetentionFacilities,
  type DetentionCatalogue,
  type DetentionFacility,
} from "@/lib/detention";
export function useDetentionLayer(active: boolean) {
  const [catalogue, setCatalogue] = useState<DetentionCatalogue>({
    facilities: [],
    directory: "unavailable",
  });
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const [visible, setVisible] = useState(false),
    [query, setQuery] = useState(""),
    [era, setEra] = useState<"all" | "historical" | "additional">("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null),
    [revision, setRevision] = useState(0);
  const [focus, setFocus] = useState<{
    id: number;
    point: DetentionFacility;
  } | null>(null);
  const id = useRef(0);
  // No background polling. Fetch only when this tab/layer is actually opened, or explicitly refreshed.
  useEffect(() => {
    if (!active && !visible) return;
    const controller = new AbortController();
    setStatus("loading");
    void fetch("/api/atlas/detention", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!Array.isArray(data.facilities)) throw Error();
        if (!controller.signal.aborted) {
          setCatalogue(data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [active, visible, revision]);
  useEffect(() => {
    if (active) setVisible(true);
  }, [active]);
  const facilities = useMemo(
    () => filterDetentionFacilities(catalogue.facilities, query, era),
    [catalogue, query, era],
  );
  const selected = visible
    ? (facilities.find((p) => p.key === selectedKey) ?? null)
    : null;
  const select = useCallback((point: DetentionFacility | null) => {
    setSelectedKey(point?.key ?? null);
    if (point?.position) setFocus({ id: ++id.current, point });
  }, []);
  return {
    catalogue,
    facilities,
    status,
    visible,
    setVisible,
    query,
    setQuery,
    era,
    setEra,
    selected,
    select,
    focusRequest: focus,
    refresh: () => setRevision((v) => v + 1),
  };
}
export type DetentionLayer = ReturnType<typeof useDetentionLayer>;
