'use client';

import React from 'react';
import { SearchRecord } from '@/types/search';

interface CitationTextProps {
  text: string;
  records: SearchRecord[];
  onSelectCitation: (recordIndex: number) => void;
}

export function CitationText({
  text,
  records,
  onSelectCitation,
}: CitationTextProps) {
  const parts = text.split(/(\[\d+\])/g);

  return (
    <span>
      {parts.map((part, idx) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (!match) {
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        }
        const num = Number(match[1]);
        const target = records[num - 1];
        if (!target) {
          return (
            <span key={idx} className="font-mono text-xs text-zinc-400">
              {part}
            </span>
          );
        }

        return (
          <button
            key={idx}
            type="button"
            title={`${target.sourceName}: ${target.title}`}
            onClick={() => onSelectCitation(num)}
            className="mx-0.5 inline-flex items-center rounded border border-amberlink/40 bg-amberlink/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-200 transition hover:bg-amberlink/30"
          >
            [{num}]
          </button>
        );
      })}
    </span>
  );
}
