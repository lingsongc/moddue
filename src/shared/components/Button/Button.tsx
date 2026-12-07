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
  iconOnly?: boolean;
  textAlign?: 'left' | 'center' | 'right';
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
  children, variant = 'primary', icon, iconPosition = 'left', iconOnly = variant === 'icon', textAlign = 'center', color, onColor,
  height, width, padding, iconSize, fontSize, expandTouchTarget, className = '', style, ref, isPending, ...props
}: ButtonProps) {
  if (iconOnly && !props['aria-label'] && !props['aria-labelledby']) {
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
    '--button-text-align': textAlign,
    width: iconOnly ? dimension(height) : dimension(width),
    ...style,
  } as CSSProperties;
  // A button that can become pending reserves spinner space up front so its width stays the same. Without an
  // icon, a matching empty slot on the other side keeps the label centred.
  const hasIcon = Boolean(icon);
  const reservesSpinner = !hasIcon && isPending !== undefined;
  const spinner = <Spinner size="var(--button-icon-size, 20px)" />;

  // A fixed-width centred label balances the icon with a spacer that gives way first when space runs out.
  const balancesIcon = hasIcon && !iconOnly && textAlign === 'center' && width !== undefined;

  function renderSlot(side: 'left' | 'right') {
    if (!hasIcon && !reservesSpinner) return null;
    if (hasIcon && side !== iconPosition) return balancesIcon ? <span className={styles.balance} aria-hidden="true" /> : null;
    return <span className={styles.slot} aria-hidden="true">
      {iconPosition === side && (isPending ? spinner : icon && <span className={styles.icon}>{icon}</span>)}
    </span>;
  }

  return (
    <AriaButton {...props} isPending={isPending} ref={ref} className={`${styles.button} ${className}`} style={variables}
      data-variant={variant} data-icon-only={iconOnly || undefined} data-has-icon={hasIcon || undefined}
      data-icon-position={iconPosition}
      data-touch-target={expandTouchTarget || undefined}>
      {iconOnly ? <span className={styles.icon} aria-hidden="true">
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
