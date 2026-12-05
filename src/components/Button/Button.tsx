// Shared button built on React Aria, with variants, an optional icon and a pending spinner.
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { Spinner } from '../Loading/Spinner';
import styles from './Button.module.css';

type ButtonVariant = 'primary' | 'tonal' | 'text' | 'icon' | 'outline';
type Dimension = number | string;
type ButtonProps = Omit<AriaButtonProps, 'children' | 'className' | 'style'> & {
  children?: ReactNode;
  variant?: ButtonVariant;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  color?: string;
  onColor?: string;
  height?: Dimension;
  width?: Dimension;
  padding?: Dimension;
  iconSize?: Dimension;
  fontSize?: Dimension;
  expandTouchTarget?: boolean;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLButtonElement>;
};
export function Button({
  children, variant = 'primary', icon, iconPosition = 'left', color, onColor,
  height, width, padding, iconSize, fontSize, expandTouchTarget, className = '', style, ref, isPending, ...props
}: ButtonProps) {
  if (variant === 'icon' && !props['aria-label'] && !props['aria-labelledby']) {
    throw new Error('Icon buttons require aria-label or aria-labelledby.');
  }
  const variables = {
    '--button-color': color,
    '--button-foreground': color,
    '--button-on-color': onColor,
    '--button-height': dimension(height),
    '--button-padding': dimension(padding),
    '--button-icon-size': dimension(iconSize),
    '--button-font-size': dimension(fontSize),
    width: variant === 'icon' ? dimension(height) : dimension(width),
    ...style,
  } as CSSProperties;
  // A button that can become pending reserves its icon space up front so its width stays the same.
  const hasSlots = Boolean(icon) || isPending !== undefined;
  const spinner = <Spinner size="var(--button-icon-size, 16px)" />;

  // The side opposite the icon gets an empty slot, which keeps the label centred on the whole button.
  function renderSlot(side: 'left' | 'right') {
    if (!hasSlots) return null;
    return <span className={`${styles.slot} ${iconPosition !== side ? styles.emptySlot : ''}`} aria-hidden="true">
      {iconPosition === side && (isPending ? spinner : icon && <span className={styles.icon}>{icon}</span>)}
    </span>;
  }

  return (
    <AriaButton {...props} isPending={isPending} ref={ref} className={`${styles.button} ${className}`} style={variables}
      data-variant={variant} data-touch-target={expandTouchTarget || undefined}>
      {variant === 'icon' ? <span className={styles.icon} aria-hidden="true">
        {isPending ? spinner : icon ?? children}
      </span> : <>
        {renderSlot('left')}
        <span className={styles.label}>{children}</span>
        {renderSlot('right')}
      </>}
    </AriaButton>
  );
}

function dimension(value: Dimension | undefined) {
  return typeof value === 'number' ? `${value}px` : value;
}
