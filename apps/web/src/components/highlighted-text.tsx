import type { ReactNode } from "react";

interface HighlightedTextProps {
  text: string;
}

export function HighlightedText({ text }: HighlightedTextProps) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let keyIndex = 0;

  while (cursor < text.length) {
    const open = text.indexOf("**", cursor);
    if (open === -1) {
      nodes.push(text.slice(cursor));
      break;
    }

    const close = text.indexOf("**", open + 2);
    if (close === -1) {
      // Unmatched opening marker renders as plain text.
      nodes.push(text.slice(cursor));
      break;
    }

    if (close === open + 2) {
      // Empty **** marker pair renders as plain text.
      nodes.push(text.slice(cursor, close + 2));
      cursor = close + 2;
      continue;
    }

    if (open > cursor) {
      nodes.push(text.slice(cursor, open));
    }

    nodes.push(
      <strong key={`hl-${keyIndex++}`} className="font-medium text-gold">
        {text.slice(open + 2, close)}
      </strong>,
    );
    cursor = close + 2;
  }

  return <>{nodes}</>;
}
