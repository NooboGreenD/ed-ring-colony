'use client';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n/I18nContext';
import { systemPageHref } from '@/lib/systemIdentity';
import type { VisitedSystemsLayer } from '@/hooks/useVisitedSystems';
export function VisitedSystemCard({ layer }: { layer: VisitedSystemsLayer }) {
  const { t, locale } = useI18n(),
    p = layer.selected;
  if (!p) return null;
  return (
    <section
      data-visited-card={p.key}
      aria-label={t('visited.title')}
      style={{
        position: 'absolute',
        bottom: 12,
        left: 12,
        zIndex: 12,
        background: '#101e1bef',
        border: '1px solid #68e8ce',
        borderRadius: 8,
        padding: 14,
        width: 300,
        maxWidth: 'calc(100% - 24px)',
        boxSizing: 'border-box',
        overflowWrap: 'anywhere',
      }}
    >
      <button
        type="button"
        aria-label={t('visited.close')}
        onClick={() => layer.select(null)}
        style={{ float: 'right' }}
      >
        ×
      </button>
      <strong style={{ color: '#68e8ce' }}>{p.name}</strong>
      <p style={{ fontSize: 12 }}>
        {t('visited.last')}:{' '}
        {new Date(p.lastVisitedAt).toLocaleString(locale, { timeZone: 'UTC' })}{' '}
        UTC
      </p>
      <p style={{ fontSize: 11 }}>
        {p.x.toFixed(2)} / {p.y.toFixed(2)} / {p.z.toFixed(2)}
      </p>
      <p style={{ fontSize: 11 }}>{t('visited.privacy')}</p>
      <button type="button" onClick={() => layer.select(p)}>
        {t('visited.focus')}
      </button>{' '}
      <Link href={systemPageHref(p.name)}>{t('visited.open')}</Link>
    </section>
  );
}
