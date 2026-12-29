'use client';

export default function DartsPrintButton({ className }: { className: string }) {
  return <button type="button" className={className} onClick={() => window.print()}>Print report</button>;
}
