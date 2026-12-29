'use client';

import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <button className="btn-ghost btn-sm bg-white" onClick={() => window.print()}>
      <Printer className="h-4 w-4" strokeWidth={1.8} />
      Print or save as PDF
    </button>
  );
}
