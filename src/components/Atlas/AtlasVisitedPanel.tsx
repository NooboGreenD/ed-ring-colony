'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n/I18nContext';
import { systemPageHref } from '@/lib/systemIdentity';
import type { VisitedSystemsLayer } from '@/hooks/useVisitedSystems';
export function AtlasVisitedPanel({ layer }: { layer: VisitedSystemsLayer }) {
  const { t, locale } = useI18n();
  const [limit, setLimit] = useState(100);
  useEffect(() => setLimit(100), [layer.query]);
  return (
    <section
      className="atlas-section visited-panel"
      aria-label={t('visited.title')}
    >
      <h3>{t('visited.title')}</h3>
      <p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
        {t('visited.privacy')}
      </p>
      <p className="muted" style={{ fontSize: 12, lineHeight: 1.6 }}>
        {t('visited.source')}
      </p>
      {layer.status === 'unauthorized' ? (
        <p role="status">
          <Link href="/login">{t('visited.login')}</Link>
        </p>
      ) : (
        <>
          <label
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <input
              type="checkbox"
              checked={layer.visible}
              onChange={(e) => layer.setVisible(e.target.checked)}
            />
            {t('visited.show')}
          </label>
          <input
            className="input"
            style={{ width: '100%', boxSizing: 'border-box', marginBottom: 8 }}
            value={layer.query}
            onChange={(e) => layer.setQuery(e.target.value)}
            aria-label={t('visited.search')}
            placeholder={t('visited.search')}
          />
          <button
            type="button"
            className="btn"
            onClick={layer.refresh}
            disabled={layer.status === 'loading'}
          >
            {t('visited.refresh')}
          </button>
          {layer.status === 'loading' && (
            <p role="status">{t('visited.loading')}</p>
          )}
          {layer.status === 'error' && <p role="alert">{t('visited.error')}</p>}
          <p role="status">
            {t('visited.count', {
              shown: layer.filtered.length,
              total: layer.systems.length,
            })}
          </p>
          {layer.status === 'ready' && !layer.systems.length && (
            <p>{t('visited.empty')}</p>
          )}
          <ul
            style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}
          >
            {layer.filtered.slice(0, limit).map((p) => (
              <li
                key={p.key}
                style={{
                  padding: 10,
                  border: '1px solid #39404b',
                  borderRadius: 6,
                  overflowWrap: 'anywhere',
                }}
              >
                <button
                  className="atlas-link-btn"
                  type="button"
                  style={{ textAlign: 'left', color: '#68e8ce' }}
                  onClick={() => layer.select(p)}
                  aria-label={`${t('visited.focus')}: ${p.name}`}
                >
                  {p.name}
                </button>
                <div style={{ fontSize: 11 }}>
                  {t('visited.last')}:{' '}
                  {new Date(p.lastVisitedAt).toLocaleString(locale, {
                    timeZone: 'UTC',
                  })}{' '}
                  UTC
                </div>
                <Link style={{ fontSize: 11 }} href={systemPageHref(p.name)}>
                  {t('visited.open')}
                </Link>
              </li>
            ))}
          </ul>
          {limit < layer.filtered.length && (
            <button
              className="btn"
              type="button"
              onClick={() => setLimit((v) => v + 100)}
            >
              {t('visited.more')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
