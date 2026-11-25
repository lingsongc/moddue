import type { IconProps as TablerIconProps, TablerIcon } from '@tabler/icons-react';

type IconProps = TablerIconProps & {
  icon: TablerIcon;
};

export function Icon({ icon: Component, size = 16, stroke = 2, ...props }: IconProps) {
  return <Component size={size} stroke={stroke} {...props} />;
}
