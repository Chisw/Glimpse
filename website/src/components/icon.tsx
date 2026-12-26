export function Icon({ name, className = "" }: { name: string; className?: string }) {
  return <i className={`ri-${name} ${className}`} aria-hidden="true" />;
}
