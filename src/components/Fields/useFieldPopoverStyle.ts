// Copies a field's corner radius and font size onto its popover, which renders outside the field.
import { useRef, useState, type CSSProperties } from 'react';

export function useFieldPopoverStyle() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const [radius, setRadius] = useState('19.5px');
  const [fontSize, setFontSize] = useState('16px');

  // Popovers portal to the document body, outside the field's CSS inheritance. The field's radius
  // and font size are copied each time the popover opens, rather than measured on every render.
  function measure() {
    if (!fieldRef.current) return;
    const style = getComputedStyle(fieldRef.current);
    setRadius(style.getPropertyValue('--field-radius').trim() || '19.5px');
    setFontSize(style.fontSize);
  }

  // Chains an owner's onOpenChange so measuring never replaces it.
  function onOpenChange(isOpen: boolean, ownerHandler?: (isOpen: boolean) => void) {
    if (isOpen) measure();
    ownerHandler?.(isOpen);
  }

  return { fieldRef, onOpenChange, popoverStyle: { '--field-radius': radius, '--field-font-size': fontSize } as CSSProperties };
}
