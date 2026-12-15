// Shared tooltip around a focusable control, shown on hover and keyboard focus, with an optional line of details.
import type { ComponentProps, ReactNode } from 'react';
import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import styles from './Tooltip.module.css';

type TooltipProps = {
  label: string;
  detail?: string;
  placement?: ComponentProps<typeof AriaTooltip>['placement'];
  offset?: number;
  isDisabled?: boolean;
  children: ReactNode;
};

export function Tooltip({ label, detail, placement = 'top', offset = 8, isDisabled, children }: TooltipProps) {
  return <TooltipTrigger delay={350} isDisabled={isDisabled}>
    {children}
    <AriaTooltip placement={placement} offset={offset} className={styles.tooltip}>
      {label}
      {detail && <span className={styles.detail}>{detail}</span>}
    </AriaTooltip>
  </TooltipTrigger>;
}
