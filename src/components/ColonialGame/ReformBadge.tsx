import type { CSSProperties } from 'react';
import { POLITICAL_BRANCHES, type PoliticalNode } from '@/lib/colonialPoliticsCatalog';
import { reformMegaTypes, reformVisualState } from '@/lib/colonialReformVisuals';
import ReformIcon from './ReformIcon';
import styles from './Politics.module.css';

export default function ReformBadge({
  node,
  learned,
}: {
  node: PoliticalNode;
  learned: string[];
}) {
  const branch = POLITICAL_BRANCHES.find((b) => b.id === node.branch)!;
  const state = reformVisualState(node, learned);
  return (
    <span
      className={styles.reformBadge}
      style={{ '--reform-color': branch.color } as CSSProperties}
      data-state={state}
      aria-hidden="true"
    >
      <ReformIcon branch={node.branch} size={26} />
      <b>{node.tier}</b>
      {reformMegaTypes(node.branch).length > 0 && <i className={styles.megaNotch}>◆</i>}
      {state === 'learned' && <i className={styles.learnedMark}>✓</i>}
    </span>
  );
}
