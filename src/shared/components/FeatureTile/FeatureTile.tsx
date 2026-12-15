// Shared feature tiles: a grid of large icon buttons with a label underneath, each opening a feature.
import type { ComponentType } from 'react';
import type { IconProps } from '@keyline-icons/react';
import styles from './FeatureTile.module.css';

export type Feature = { id: string; label: string; icon: ComponentType<IconProps>; onPress: () => void };

export function FeatureTiles({ features, label }: { features: Feature[]; label?: string }) {
  return <ul className={styles.tiles} aria-label={label}>
    {features.map(feature => <li key={feature.id}><FeatureTile {...feature} /></li>)}
  </ul>;
}

export function FeatureTile({ label, icon: Icon, onPress }: Omit<Feature, 'id'>) {
  return <button type="button" className={styles.tile} onClick={onPress}>
    <span className={styles.icon} aria-hidden="true"><Icon size={24} /></span>
    <span>{label}</span>
  </button>;
}
