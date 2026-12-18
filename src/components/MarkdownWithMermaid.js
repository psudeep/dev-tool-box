import React, { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import MermaidDiagram from './MermaidDiagram';

marked.setOptions({
  breaks: true,
  gfm: true,
});

const MERMAID_FENCE_RE = /```mermaid\s*\n([\s\S]*?)```/gi;

/**
 * Splits Markdown into standard GFM segments and live Mermaid diagram blocks.
 */
export function splitMarkdownSegments(markdown = '') {
  const segments = [];
  const text = String(markdown || '');
  MERMAID_FENCE_RE.lastIndex = 0;

  let lastIndex = 0;
  let match;
  while ((match = MERMAID_FENCE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'markdown', content: text.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'mermaid', content: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'markdown', content: text.slice(lastIndex) });
  }

  return segments;
}

export default function MarkdownWithMermaid({ markdown = '', className = '' }) {
  const segments = useMemo(() => splitMarkdownSegments(markdown), [markdown]);

  return (
    <div className={`md-mermaid-doc ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'mermaid') {
          return <MermaidDiagram key={`mmd-${idx}`} code={seg.content} />;
        }
        const html = DOMPurify.sanitize(marked.parse(seg.content));
        return (
          <div
            key={`md-${idx}`}
            className="md-mermaid-chunk"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </div>
  );
}
