"use client";
import { useEffect, useMemo, useState } from "react";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { eliteToThreeCentered } from "@/lib/ed3dCanon";
import { useI18n } from "@/lib/i18n/I18nContext";
import type { DetentionFacility } from "@/lib/detention";
function PrisonMarker({
  facility,
  selected,
  onSelect,
  material,
}: {
  facility: DetentionFacility;
  selected: boolean;
  onSelect: (point: DetentionFacility) => void;
  material: THREE.SpriteMaterial;
}) {
  const { t } = useI18n();
  const [hover, setHover] = useState(false);
  const pos = useMemo(
    () => eliteToThreeCentered(facility.position!),
    [facility.position],
  );
  return (
    <group position={[pos.x, pos.y, pos.z]}>
      <sprite
        material={material}
        scale={selected ? [0.026, 0.026, 1] : [0.02, 0.02, 1]}
        renderOrder={8}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(facility);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      />
      {(hover || selected) && (
        <Html
          center
          zIndexRange={[8, 7]}
          style={{
            pointerEvents: "none",
            transform: "translateY(-24px)",
            whiteSpace: "nowrap",
          }}
        >
          <div
            data-detention-marker={facility.key}
            style={{
              color: "#edc6ff",
              background: "#17121fed",
              border: "1px solid #a67bc0",
              padding: "4px 7px",
              fontSize: 11,
            }}
          >
            {facility.name}
            <small style={{ display: "block", color: "#c2c6d0" }}>
              {facility.system}
            </small>
            {facility.reportedSystem && (
              <small
                style={{
                  display: "block",
                  color: "#e9bb79",
                  whiteSpace: "normal",
                  maxWidth: 250,
                }}
              >
                {t("detention.reportedSystem")}
              </small>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
/** Fixed-screen-size barred marker. One shared texture/material; no per-frame allocations or polling. */
export function DetentionMarkers({
  facilities,
  selectedKey,
  onSelect,
}: {
  facilities: DetentionFacility[];
  selectedKey: string | null;
  onSelect: (point: DetentionFacility) => void;
}) {
  const { texture, material } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#201827";
    c.fillRect(9, 9, 46, 46);
    c.strokeStyle = "#ddb0f5";
    c.lineWidth = 4;
    c.strokeRect(9, 9, 46, 46);
    for (const x of [22, 32, 42]) {
      c.beginPath();
      c.moveTo(x, 15);
      c.lineTo(x, 49);
      c.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    });
    return { texture, material };
  }, []);
  useEffect(
    () => () => {
      material.dispose();
      texture.dispose();
    },
    [material, texture],
  );
  return (
    <group>
      {facilities
        .filter((p) => p.position)
        .map((p) => (
          <PrisonMarker
            key={p.key}
            facility={p}
            selected={p.key === selectedKey}
            onSelect={onSelect}
            material={material}
          />
        ))}
    </group>
  );
}
