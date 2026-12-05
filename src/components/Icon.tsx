// Renders a Keyline icon, or one of the custom SVG icons coloured by the theme.
import { useId, type ComponentType } from 'react';
import type { IconProps as KeylineIconProps } from '@keyline-icons/react';

export type CustomIcon = 'home' | 'calendar' | 'notebook' | 'grid-squares';
type IconProps = Omit<KeylineIconProps, 'stroke'> & {
  icon: ComponentType<KeylineIconProps> | CustomIcon;
  filled?: boolean;
};

export function Icon({ icon, size = 16, strokeWidth = 2, filled = false, ...props }: IconProps) {
  const maskId = useId();
  if (typeof icon !== 'string') {
    const Component = icon;
    return <Component size={size} strokeWidth={strokeWidth} {...props} />;
  }

  // Alpha masking preserves authored geometry while colouring baked-in black SVGs with the theme.
  const source = `${import.meta.env.BASE_URL}icons/${icon}${filled ? '-fill' : ''}.svg`;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" focusable="false" {...props}>
    <defs>
      <mask id={maskId} x="0" y="0" width="24" height="24" maskUnits="userSpaceOnUse" style={{ maskType: 'alpha' }}>
        <image href={source} width="24" height="24" />
      </mask>
    </defs>
    <path d="M0 0h24v24H0z" fill="currentColor" mask={`url(#${maskId})`} />
  </svg>;
}
