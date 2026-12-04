import type { ComponentProps } from 'react';
import type { LucideIcon } from 'lucide-react';

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary';
};

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button {...props} type={type} className={`button button--${variant} ${className}`.trim()} />
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'aria-label' | 'children' | 'type'> & {
  icon: LucideIcon;
  label: string;
};

export function IconButton({ icon: Icon, label, className = '', ...props }: IconButtonProps) {
  return (
    <button
      title={label}
      {...props}
      type="button"
      aria-label={label}
      className={`icon-button ${className}`.trim()}
    >
      <Icon aria-hidden="true" size={16} />
    </button>
  );
}
