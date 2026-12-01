import {
  FRONTIER_RESEARCH,
  FRONTIER_SKILLS,
  isFrontierResearch,
  isFrontierSkill,
} from '@/lib/colonialFrontier';
import type { ReactNode } from 'react';
import type { DevelopmentIcon as IconKind } from '@/lib/colonialDevelopmentTree';

const art: Partial<Record<IconKind, ReactNode>> = {
  warehouse: (
    <>
      <path d="M5 15 24 5 43 15v27H5ZM5 15l19 10 19-10M24 25v17M10 29h8m12 3h8" />
    </>
  ),
  expansionBoom: (
    <>
      <circle cx="24" cy="24" r="5" />
      <path d="m24 3 4 12 12-8-8 12 13 5-13 5 8 12-12-8-4 12-4-12-12 8 8-12-13-5 13-5-8-12 12 8Z" />
    </>
  ),
  administrationSpeed: (
    <>
      <rect x="13" y="13" width="22" height="22" rx="3" />
      <path d="M18 4v9m12-9v9M18 35v9m12-9v9M4 18h9m-9 12h9m22-12h9m-9 12h9M26 17l-8 9h7l-3 7 10-11h-8z" />
    </>
  ),
  administrationBuilding: (
    <>
      <path d="M4 42h40M8 42V21l12-9 12 9v21M14 27h12v15M25 5h16v16M33 5v20m-5 0h10M4 21h32" />
    </>
  ),
  expansionDrive: (
    <>
      <circle cx="9" cy="34" r="4" />
      <circle cx="38" cy="10" r="4" />
      <path d="M13 34h14V10h7M20 25l7-7 7 7M5 10h13M5 16h9" />
    </>
  ),
  colonyLogistics: (
    <>
      <path d="m5 14 18-9 19 9v24H5zM5 14l18 9 19-9M23 23v15" />
      <path d="m29 28 5 5 9-12" stroke="#e5bd78" />
    </>
  ),
  colonyFabrication: (
    <>
      <path d="M5 23h16v19H5zM27 23h16v19H27zM16 5h16v12H16zM24 17v6M13 23v-4h22v4" />
      <path d="M10 29h6m16 0h6M20 10h8" stroke="#e5bd78" />
    </>
  ),
  tradeNexus: (
    <>
      <circle cx="24" cy="24" r="19" />
      <ellipse cx="24" cy="20" rx="11" ry="5" />
      <path d="M13 20v12c0 7 22 7 22 0V20m-22 6c0 7 22 7 22 0" stroke="#e5bd78" />
    </>
  ),
  industryNexus: (
    <>
      <circle cx="24" cy="24" r="19" />
      <path d="M11 34V19l9 5v-9l8 8V10h7v24z" stroke="#e5bd78" />
    </>
  ),
  scienceNexus: (
    <>
      <circle cx="24" cy="24" r="19" />
      <ellipse cx="24" cy="24" rx="15" ry="6" transform="rotate(50 24 24)" />
      <ellipse cx="24" cy="24" rx="15" ry="6" transform="rotate(-50 24 24)" />
      <circle cx="24" cy="24" r="3" stroke="#e5bd78" />
    </>
  ),
  repairNexus: (
    <>
      <circle cx="24" cy="24" r="19" />
      <path d="M24 11v26M11 24h26" stroke="#e5bd78" />
      <path d="m13 10-6 4 3 6m25 18 6-4-3-6" />
    </>
  ),
  magnate: (
    <>
      <path d="m6 17 8-8 10 10L34 9l8 8-5 22H11zM12 32h24" />
      <circle cx="24" cy="27" r="4" stroke="#e5bd78" />
    </>
  ),
  fabricator: (
    <>
      <path d="m24 5 18 10v20L24 45 6 35V15zM6 15l18 10 18-10M24 25v20" />
      <path d="m15 11 18 10M17 30h5" stroke="#e5bd78" />
    </>
  ),
  logistician: (
    <>
      <circle cx="24" cy="24" r="6" />
      <circle cx="7" cy="8" r="4" />
      <circle cx="41" cy="8" r="4" />
      <circle cx="7" cy="40" r="4" />
      <circle cx="41" cy="40" r="4" />
      <path d="m10 11 10 9m8 8 10 9m-28 0 10-9m8-8 10-9" />
    </>
  ),
  governor: (
    <>
      <circle cx="24" cy="9" r="5" />
      <circle cx="8" cy="33" r="5" />
      <circle cx="40" cy="33" r="5" />
      <path d="M24 14v6M10 28l9-11m10 0 9 11M13 35h22" />
      <ellipse cx="24" cy="28" rx="7" ry="3" stroke="#e5bd78" />
      <path d="M17 28v8c0 4 14 4 14 0v-8m-14 4c0 4 14 4 14 0" stroke="#e5bd78" />
    </>
  ),
  financier: (
    <>
      <ellipse cx="16" cy="31" rx="10" ry="4" />
      <path d="M6 31v6c0 5 20 5 20 0v-6M6 25v6M26 25v6" />
      <ellipse cx="16" cy="25" rx="10" ry="4" />
      <path d="m22 18 8-8 6 5 8-10M35 5h9v9" stroke="#e5bd78" />
      <path d="M32 24v15m6-20v20m6-15v15" />
    </>
  ),
  photovoltaics: (
    <>
      <circle cx="35" cy="10" r="5" />
      <path d="m6 22 25-7 10 21-26 7zM10 30l26-7M19 18l10 21M24 3v6M43 9h4" />
      <path d="m24 22-5 9h7l-4 8" stroke="#e5bd78" />
    </>
  ),
  superconductors: (
    <>
      <path d="M5 10h14v10H5zM29 28h14v10H29zM19 15h16v13M12 20v13h17" />
      <path d="m26 3-7 11h8l-5 10M20 33h9" stroke="#e5bd78" />
    </>
  ),
  hydroponics: (
    <>
      <path d="M6 37a18 24 0 0 1 36 0zM3 42h42M24 37V21" />
      <path
        d="M24 29c-12 0-13-10-13-10 12-1 13 10 13 10Zm0-5c0-11 12-12 12-12 0 12-12 12-12 12Z"
        stroke="#e5bd78"
      />
    </>
  ),
  recycling: (
    <>
      <path d="m18 8 7-4 8 14M39 20l7 11-8 12H23M19 40H7L2 29l9-14" />
      <path d="m25 16 8 2 2-8M24 35l-4 8 8 4M6 21l5-8 7 7" stroke="#e5bd78" />
    </>
  ),
  maintenance: (
    <>
      <path d="m27 7 2 9 8-1 5 9-6 6 1 8-10 5-6-7-9 1-5-10 7-6-1-8z" />
      <path d="m16 25 6 6 12-14" stroke="#e5bd78" />
    </>
  ),
  pathfinder: (
    <>
      <circle cx="24" cy="24" r="17" />
      <path d="m24 9 6 15-6 15-6-15zM5 7l4 4m30 26 4 4" />
      <path d="M12 24h24m-12-9v18" stroke="#e5bd78" />
    </>
  ),
  provisioner: (
    <>
      <path d="M8 12h32v28H8zM8 20h32M18 12V6h12v6" />
      <path d="M24 24v12m-6-6h12M13 16h22" stroke="#e5bd78" />
    </>
  ),
  scavenger: (
    <>
      <path d="m6 18 18-9 18 9v20H6zM6 24h36M24 24v14" />
      <path d="m24 12 3-7 3 7 7 3-7 3-3 7-3-7-7-3z" stroke="#e5bd78" />
    </>
  ),
  dispatcher: (
    <>
      <rect x="15" y="15" width="18" height="18" rx="3" />
      <circle cx="7" cy="7" r="4" />
      <circle cx="41" cy="7" r="4" />
      <circle cx="7" cy="41" r="4" />
      <circle cx="41" cy="41" r="4" />
      <path d="m10 10 7 7m14 14 7 7M10 38l7-7m14-14 7-7M20 24h8m-4-4v8" stroke="#e5bd78" />
    </>
  ),
  extraction: (
    <>
      <path d="M6 10h36M12 5v10m8-10v10m8-10v10m8-10v10M24 15v22m-6-6 6 8 6-8" />
      <path d="m5 42 7-6 8 8m7-1 8-8 8 7" stroke="#e5bd78" />
    </>
  ),
  automation: (
    <>
      <path d="M5 42h38M10 40V28l10-8 7 4 9-12M32 8l9 4-3 8M13 27l5 9m6-13 5 10" />
      <circle cx="20" cy="20" r="4" stroke="#e5bd78" />
      <circle cx="12" cy="28" r="4" stroke="#e5bd78" />
      <path d="M5 6h14v8H5z" />
    </>
  ),
  computation: (
    <>
      <rect x="14" y="14" width="20" height="20" rx="3" />
      <path d="M19 19h10v10H19zM19 5v9m10-9v9M19 34v9m10-9v9M5 19h9m-9 10h9m20-10h9m-9 10h9" />
      <circle cx="24" cy="24" r="2" stroke="#e5bd78" />
    </>
  ),
  navigation: (
    <>
      <circle cx="24" cy="24" r="17" />
      <path d="m30 12-3 16-15 8 7-16zM24 2v5m0 34v5M2 24h5m34 0h5" />
      <path d="m19 20 8 8" stroke="#e5bd78" />
    </>
  ),
  doctrine: (
    <>
      <path d="m24 5 16 6v12c0 10-16 20-16 20S8 33 8 23V11z" />
      <path d="M13 24h7l3-9 4 18 3-9h6" stroke="#e5bd78" />
    </>
  ),
  recovery: (
    <>
      <path d="M6 21a18 18 0 0 1 31-10l4 5M41 6v10H31M42 27A18 18 0 0 1 11 38l-4-5M7 43V33h10" />
      <path d="M24 15v18m-9-9h18" stroke="#e5bd78" />
    </>
  ),
  quartermaster: (
    <>
      <path d="m7 13 17-8 17 8v26H7zM7 13l17 8 17-8M24 21v18" />
      <path d="M13 27h6m-6 6h6m10-8h6m-6 6h6" stroke="#e5bd78" />
    </>
  ),
  scientist: (
    <>
      <path d="M18 5h12m-9 0v15L10 40h28L27 20V5M15 30h18" />
      <circle cx="24" cy="34" r="2" stroke="#e5bd78" />
      <path d="M6 8v8m-4-4h8m27 1h9m-4-4v8" stroke="#e5bd78" />
    </>
  ),
  metallurgist: (
    <>
      <path d="M9 41V21h30v20M15 21V10h18v11M7 41h34M19 6h10" />
      <path d="M24 26c-8 8-5 12 0 12s8-4 0-12z" stroke="#e5bd78" />
    </>
  ),
  navigator: (
    <>
      <circle cx="12" cy="11" r="4" />
      <circle cx="36" cy="37" r="4" />
      <path d="M16 11h17c13 0 13 14 0 14H15c-13 0-13 12-3 12h20" />
      <path d="m31 5 6 6-6 6M18 31l-6 6 6 6" stroke="#e5bd78" />
    </>
  ),
  tactician: (
    <>
      <path d="M5 8h38v32H5zM5 16h38M13 8v32m-8-8h38" />
      <path d="m20 23 5 5 10-9M31 31l6 6m0-6-6 6" stroke="#e5bd78" />
    </>
  ),
  engineer: (
    <>
      <path d="m14 5 7 4v8l-6 6-8-1-4-7 8 3 5-5zM20 22l18 18 5-5-18-18" />
      <path d="M33 7v12m-6-6h12" stroke="#e5bd78" />
    </>
  ),

  economy: (
    <>
      <path d="M8 31 19 20l9 5 12-15" stroke="#e5bd78" />
      <path d="M31 10h9v9" stroke="#e5bd78" />
      <ellipse cx="16" cy="34" rx="9" ry="4" />
      <path d="M7 34v5c0 5 18 5 18 0v-5M7 29v5M25 29v5" />
      <ellipse cx="16" cy="29" rx="9" ry="4" />
      <path d="M32 30v11m6-17v17" opacity=".6" />
    </>
  ),
  logistics: (
    <>
      <path d="m15 13 9-5 9 5v11l-9 5-9-5zM15 13l9 5 9-5M24 18v11" />
      <path d="M8 32h32M34 27l6 5-6 5M14 38H7m4-12H5" stroke="#e5bd78" />
      <circle cx="16" cy="39" r="3" />
      <circle cx="32" cy="39" r="3" />
    </>
  ),
  administration: (
    <>
      <path d="M12 6h24v36H12zM12 18h24M12 30h24" />
      <path d="M17 12h1m5 0h8M17 24h1m5 0h8M17 36h1m5 0h8" stroke="#e5bd78" />
      <path d="M7 15H4m3 9H4m3 9H4m34-18h4m-4 9h4m-4 9h4" opacity=".5" />
    </>
  ),
  expansion: (
    <>
      <circle cx="24" cy="24" r="8" />
      <path d="M24 4v10m0 20v10M4 24h10m20 0h10M10 10l7 7m14 14 7 7M10 38l7-7m14-14 7-7" />
      <circle cx="24" cy="4" r="2" stroke="#e5bd78" />
      <circle cx="44" cy="24" r="2" stroke="#e5bd78" />
      <circle cx="10" cy="38" r="2" stroke="#e5bd78" />
      <path d="m20 24 3 3 6-7" stroke="#e5bd78" />
    </>
  ),
  fleet: (
    <>
      <path d="m24 5 9 29-9-6-9 6zM24 12v12" />
      <path d="m8 23 5 17-5-3-5 3zm32 0 5 17-5-3-5 3z" opacity=".65" />
      <path d="M21 35v7m6-7v7" stroke="#e5bd78" />
    </>
  ),
  shipyard: (
    <>
      <path d="M6 7v31h36V7M6 13h8m20 0h8M6 30h7m22 0h7" />
      <path d="m24 10 8 21-8-4-8 4zM24 16v7" stroke="#e5bd78" />
      <path d="M13 43h22M18 38v5m12-5v5" />
    </>
  ),
  weapons: (
    <>
      <circle cx="24" cy="24" r="14" opacity=".6" />
      <path d="M24 4v9m0 22v9M4 24h9m22 0h9" />
      <path d="m18 29 12-12m-2-5 8 8M14 25l9 9" stroke="#e5bd78" />
      <path d="m12 36 5-5m16-18 5-5" stroke="#e5bd78" />
    </>
  ),
  armor: (
    <>
      <path d="m24 5 16 6v12c0 10-16 20-16 20S8 33 8 23V11z" />
      <path d="m24 12 10 4v7c0 6-10 13-10 13s-10-7-10-13v-7z" stroke="#e5bd78" />
      <path d="M24 12v24m-10-13h20" opacity=".6" />
    </>
  ),
  dyson: (
    <>
      <circle cx="24" cy="24" r="7" fill="#e5bd7833" stroke="#e5bd78" />
      <ellipse cx="24" cy="24" rx="20" ry="10" transform="rotate(-35 24 24)" />
      <ellipse cx="24" cy="24" rx="20" ry="10" transform="rotate(65 24 24)" />
      <path d="m24 3 2 4m17 17-4 2M24 45l-2-4M3 24l4-2" stroke="#e5bd78" />
    </>
  ),
  reserves: (
    <>
      <path d="M10 11h28v29H10zM17 11V6h14v5M10 19h28" />
      <path d="M24 23v12m-6-6h12" stroke="#e5bd78" />
      <path d="M15 15h18M15 44h18" opacity=".6" />
    </>
  ),
  engineering: (
    <>
      <path d="m8 31 16-9 16 9-16 10zM8 31v6l16 9 16-9v-6M24 41v5" />
      <path d="m16 17 5-5-1-7 7 4 2 6-6 6M17 17l-9 9" stroke="#e5bd78" />
      <path d="m33 9 7 7m-9-2 7-7" opacity=".6" />
    </>
  ),
  trade: (
    <>
      <circle cx="24" cy="24" r="10" />
      <path d="M20 20h8m-8 8h8M24 17v14" stroke="#e5bd78" />
      <path d="M7 22A17 17 0 0 1 36 12l4 4M41 26A17 17 0 0 1 12 36l-4-4M40 8v8h-8M8 40v-8h8" />
    </>
  ),
};

/** Purpose-built vector illustrations: readable at node and inspector sizes, no font glyphs. */
export default function DevelopmentIcon({
  kind,
  size = 48,
  decorative = false,
}: {
  kind: IconKind;
  size?: number;
  decorative?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={decorative || undefined}
      role={decorative ? undefined : 'img'}
      aria-label={
        decorative
          ? undefined
          : `Иллюстрация: ${
              isFrontierResearch(kind)
                ? FRONTIER_RESEARCH[kind].name
                : isFrontierSkill(kind)
                  ? FRONTIER_SKILLS[kind].name
                  : {
                      warehouse: 'Межзвёздные хранилища',
                      expansionBoom: 'Бум экспансии',
                      administrationSpeed: 'процессор и ускорение',
                      administrationBuilding: 'автоматический строительный комплекс',
                      photovoltaics: 'солнечная панель и энергия',
                      superconductors: 'сверхпроводящая энергосеть',
                      hydroponics: 'гидропонный купол и росток',
                      recycling: 'замкнутый цикл переработки',
                      maintenance: 'шестерня диагностики',
                      pathfinder: 'экспедиционный компас',
                      provisioner: 'экспедиционный запас',
                      scavenger: 'контейнер с находками',
                      dispatcher: 'диспетчерская сеть',
                      extraction: 'глубинный бур',
                      automation: 'промышленный манипулятор',
                      computation: 'вычислительный процессор',
                      navigation: 'гиперкомпас',
                      doctrine: 'спасательные протоколы',
                      recovery: 'наноремонт',
                      expansionDrive: 'колониальные маршруты',
                      colonyLogistics: 'грузовая сеть',
                      colonyFabrication: 'модульные колонии',
                      tradeNexus: 'торговый синдикат',
                      industryNexus: 'промышленное ядро',
                      scienceNexus: 'научный консорциум',
                      repairNexus: 'ремонтный контур',
                      magnate: 'корона колоний',
                      fabricator: 'модуль сборки',
                      logistician: 'единая сеть',
                      governor: 'сеть колоний и кредитный доход',
                      financier: 'кредиты и рост дохода',
                      quartermaster: 'склад снабжения',
                      scientist: 'научная экспертиза',
                      metallurgist: 'плавильная печь',
                      navigator: 'звёздный маршрут',
                      tactician: 'тактический планшет',
                      engineer: 'ремонтный инструмент',
                      economy: 'финансы и торговля',
                      logistics: 'грузовой маршрут',
                      administration: 'серверный комплекс',
                      expansion: 'сеть новых систем',
                      fleet: 'экспедиционная эскадра',
                      shipyard: 'корабль в орбитальном доке',
                      weapons: 'корабельное орудие и прицел',
                      armor: 'композитный щит',
                      dyson: 'сфера вокруг звезды',
                      reserves: 'контейнер снабжения',
                      engineering: 'инструменты и сплавы',
                      trade: 'обмен и кредиты',
                    }[kind]
            }`
      }
      data-development-icon={kind}
    >
      {art[kind] ??
        (() => {
          const meta = isFrontierResearch(kind)
            ? FRONTIER_RESEARCH[kind]
            : isFrontierSkill(kind)
              ? FRONTIER_SKILLS[kind]
              : null;
          const base = {
            credits: 'economy',
            ore: 'extraction',
            alloy: 'automation',
            data: 'computation',
            supplies: 'logistics',
            parts: 'shipyard',
          } as const;
          return (
            <>
              {meta ? art[base[meta.resource]] : null}
              <circle cx="38" cy="38" r="8" fill="#10171e" />
              <text x="38" y="41" fontSize="9" textAnchor="middle" fill="#efc67e" stroke="none">
                {meta ? meta.amount : '+'}
              </text>
            </>
          );
        })()}
    </svg>
  );
}
