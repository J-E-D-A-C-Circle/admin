'use client';

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  useId,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface SelectContextValue {
  value: string;
  onValueChange: (val: string) => void;
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  disabled?: boolean;
  listboxId: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  labelsMap: Map<string, React.ReactNode>;
}

const SelectContext = createContext<SelectContextValue | null>(null);

function useSelectContext() {
  const ctx = useContext(SelectContext);
  if (!ctx) throw new Error('Select components must be wrapped in <Select>');
  return ctx;
}

function extractLabels(children: React.ReactNode, map: Map<string, React.ReactNode>) {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as Record<string, unknown>;
    if ((child.type as { __isSelectItem?: boolean })?.__isSelectItem && typeof props.value === 'string') {
      map.set(props.value, props.children as React.ReactNode);
    } else if (props?.children) {
      extractLabels(props.children as React.ReactNode, map);
    }
  });
}

export interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
}

export function Select({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  disabled = false,
  children,
}: SelectProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const reactId = useId();
  const listboxId = `ui-select-listbox-${reactId}`;

  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : uncontrolledValue;

  const handleValueChange = useCallback(
    (next: string) => {
      if (!isControlled) setUncontrolledValue(next);
      onValueChange?.(next);
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
    },
    [isControlled, onValueChange]
  );

  const labelsMap = useMemo(() => {
    const map = new Map<string, React.ReactNode>();
    extractLabels(children, map);
    return map;
  }, [children]);

  useEffect(() => {
    if (!open) return;

    const getOptions = (): HTMLButtonElement[] => {
      if (!contentRef.current) return [];
      return Array.from(
        contentRef.current.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)')
      );
    };

    // Focus currently selected option or first option when opened
    requestAnimationFrame(() => {
      const options = getOptions();
      const selected = options.find((el) => el.getAttribute('aria-selected') === 'true');
      (selected || options[0])?.focus();
    });

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        contentRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        const options = getOptions();
        if (options.length === 0) return;
        e.preventDefault();
        const activeIdx = options.findIndex((el) => el === document.activeElement);
        let nextIdx = 0;
        if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = options.length - 1;
        } else if (e.key === 'ArrowDown') {
          nextIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % options.length;
        } else if (e.key === 'ArrowUp') {
          nextIdx = activeIdx <= 0 ? options.length - 1 : activeIdx - 1;
        }
        options[nextIdx]?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <SelectContext.Provider
      value={{
        value,
        onValueChange: handleValueChange,
        open,
        setOpen,
        disabled,
        listboxId,
        triggerRef,
        contentRef,
        labelsMap,
      }}
    >
      {children}
    </SelectContext.Provider>
  );
}

export interface SelectTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export function SelectTrigger({
  className = '',
  style,
  children,
  onClick,
  onKeyDown,
  disabled: triggerDisabled,
  ...props
}: SelectTriggerProps) {
  const { open, setOpen, disabled, listboxId, triggerRef } = useSelectContext();
  const isDisabled = Boolean(disabled || triggerDisabled);

  return (
    <button
      {...props}
      ref={triggerRef}
      type="button"
      role="combobox"
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-controls={open ? listboxId : undefined}
      disabled={isDisabled}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented && !isDisabled) {
          setOpen((prev) => !prev);
        }
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || isDisabled) return;
        if (
          e.key === 'ArrowDown' ||
          e.key === 'ArrowUp' ||
          e.key === 'Enter' ||
          e.key === ' '
        ) {
          e.preventDefault();
          setOpen(true);
        }
      }}
      data-state={open ? 'open' : 'closed'}
      className={`ui-select-trigger ${className}`.trim()}
      style={style}
    >
      <span className="ui-select-trigger-value">{children}</span>
      <ChevronDown
        className={`ui-select-chevron ${open ? 'open' : ''}`}
        style={{ width: '15px', height: '15px', flexShrink: 0 }}
      />
    </button>
  );
}

export function SelectValue({ placeholder = 'Select an option...' }: { placeholder?: string }) {
  const { value, labelsMap } = useSelectContext();
  const label = value !== '' ? labelsMap.get(value) : undefined;

  if (label !== undefined) {
    return <span className="ui-select-value-text">{label}</span>;
  }

  return <span className="ui-select-placeholder">{placeholder}</span>;
}

export interface SelectContentProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function SelectContent({ children, className = '', style }: SelectContentProps) {
  const { open, listboxId, triggerRef, contentRef } = useSelectContext();
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const preferredMax = 280;

    const placeAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(preferredMax, placeAbove ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 160);
    const clampedLeft = Math.min(Math.max(8, rect.left), Math.max(8, viewportW - width - 8));

    setCoords({
      top: placeAbove ? rect.top - 6 : rect.bottom + 6,
      left: clampedLeft,
      width,
      maxHeight,
      placement: placeAbove ? 'top' : 'bottom',
    });
  }, [triggerRef]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  if (!open || typeof document === 'undefined' || !coords) return null;

  return createPortal(
    <div
      ref={contentRef}
      id={listboxId}
      role="listbox"
      data-placement={coords.placement}
      className={`ui-select-content ${className}`.trim()}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        minWidth: coords.width,
        maxWidth: 'min(360px, calc(100vw - 16px))',
        maxHeight: coords.maxHeight,
        transform: coords.placement === 'top' ? 'translateY(-100%)' : undefined,
        ...style,
      }}
    >
      <div className="ui-select-viewport">{children}</div>
    </div>,
    document.body
  );
}

export interface SelectItemProps {
  value: string;
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

export function SelectItem({ value, children, disabled = false, className = '' }: SelectItemProps) {
  const { value: selectedValue, onValueChange } = useSelectContext();
  const isSelected = selectedValue === value;

  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      disabled={disabled}
      data-state={isSelected ? 'checked' : 'unchecked'}
      onClick={() => {
        if (!disabled) onValueChange(value);
      }}
      className={`ui-select-item ${isSelected ? 'selected' : ''} ${className}`.trim()}
    >
      <span className="ui-select-item-indicator">
        {isSelected && <Check style={{ width: '14px', height: '14px' }} />}
      </span>
      <span className="ui-select-item-label">{children}</span>
    </button>
  );
}

(SelectItem as unknown as { __isSelectItem: boolean }).__isSelectItem = true;
