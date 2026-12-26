import React from 'react';
import { cn } from '../../lib/utils';

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="px-1 py-0.5 rounded bg-black/8 dark:bg-white/10 font-mono text-[0.9em]"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={keyIdx++} className="italic">
          {raw.slice(1, -1)}
        </em>,
      );
    } else {
      tokens.push(raw);
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function FormattedMessage({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (!listItems.length || !listType) return;
    if (listType === 'ul') {
      blocks.push(
        <ul key={blockKey++} className="list-disc pl-5 space-y-1 my-1.5">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
    } else {
      blocks.push(
        <ol key={blockKey++} className="list-decimal pl-5 space-y-1 my-1.5">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
    }
    listItems = [];
    listType = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(bulletMatch[1]);
      continue;
    }

    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (orderedMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(orderedMatch[1]);
      continue;
    }

    flushList();

    const headingMatch = /^#{1,3}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push(
        <p key={blockKey++} className="font-semibold mt-2 mb-1">
          {renderInline(headingMatch[1])}
        </p>,
      );
      continue;
    }

    blocks.push(
      <p key={blockKey++} className="my-1 leading-relaxed">
        {renderInline(trimmed)}
      </p>,
    );
  }

  flushList();

  return <div className={cn('space-y-0.5 break-words', className)}>{blocks}</div>;
}
