/** "Smart Choice Contractors USA" on one line, or the name with the tagline underneath. */
export function BrandText({ name, tagline, oneLine }: { name: string; tagline: string; oneLine: boolean }) {
  const extra = tagline.trim();
  if (oneLine) return <span><strong>{name}{extra && <span className="brand-tagline-inline"> {extra}</span>}</strong></span>;
  return <span><strong>{name}</strong>{extra && <small>{extra}</small>}</span>;
}
