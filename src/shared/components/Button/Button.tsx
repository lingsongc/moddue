// Shared button built on React Aria, with variants, an optional icon and a pending spinner. Given whether it is selected, it
// is a toggle.
import { Button as AriaButton, ToggleButton, type ButtonProps as AriaButtonProps, type ToggleButtonProps } from 'react-aria-components';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { Spinner } from '../Loading/Spinner';
import styles from './Button.module.css';

type ButtonVariant = 'primary' | 'tonal' | 'plain' | 'outline' | 'text';
type Dimension = number | string;
type ButtonProps = Omit<AriaButtonProps, 'children' | 'className' | 'style'> & {
  children?: ReactNode;
  variant?: ButtonVariant;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  iconOnly?: boolean;
  isSelected?: boolean;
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
  children, variant = 'primary', icon, iconPosition = 'left', iconOnly, textAlign = 'center', color, onColor,
  height, width, padding, iconSize, fontSize, expandTouchTarget, className = '', style, ref, isPending, isSelected, ...props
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
  const hasIcon = Boolean(icon);
  const spinner = <Spinner size="var(--button-icon-size, 20px)" />;

  // A fixed-width centred label balances the icon with a spacer that gives way first when space runs out.
  const balancesIcon = hasIcon && !iconOnly && textAlign === 'center' && width !== undefined;

  function renderSlot(side: 'left' | 'right') {
    if (!hasIcon) return null;
    if (hasIcon && side !== iconPosition) return balancesIcon ? <span className={styles.balance} aria-hidden="true" /> : null;
    return <span className={styles.slot} aria-hidden="true">
      {iconPosition === side && (isPending ? spinner : icon && <span className={styles.icon}>{icon}</span>)}
    </span>;
  }

  const shared = {
    ref, className: `${styles.button} ${className}`, style: variables,
    'data-variant': variant, 'data-icon-only': iconOnly || undefined, 'data-has-icon': hasIcon || undefined,
    'data-icon-position': iconPosition, 'data-touch-target': expandTouchTarget || undefined,
  };
  const content = (
    <>
      {iconOnly ? <span className={styles.icon} aria-hidden="true">
        {isPending ? spinner : icon ?? children}
      </span> : <>
        {renderSlot('left')}
        <span className={styles.label}>{children}</span>
        {renderSlot('right')}
        {!hasIcon && isPending && <span className={styles.pending} aria-hidden="true">{spinner}</span>}
      </>}
    </>
  );
  return isSelected === undefined
    ? <AriaButton {...props} {...shared} isPending={isPending}>{content}</AriaButton>
    : <ToggleButton {...props as ToggleButtonProps} {...shared} isSelected={isSelected}>{content}</ToggleButton>;
}

function dimension(value: Dimension | undefined) {
  return typeof value === 'number' ? `${value}px` : value;
}
