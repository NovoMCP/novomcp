'use client';

import { useTheme } from 'next-themes';
import { useEffect, useId, useState } from 'react';

/** Draws a Mermaid chart in the brand colors. Until it is ready, or if it fails, the source shows. */
export function Mermaid({ chart }: { chart: string }) {
  const id = `mermaid-${useId().replace(/[^\w]/g, '')}`;
  const { resolvedTheme } = useTheme();
  const [svg, setSvg] = useState<string>();

  useEffect(() => {
    let live = true;
    const dark = resolvedTheme === 'dark';
    (async () => {
      const { default: mermaid } = await import('mermaid');
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: {
          fontFamily: 'var(--ff-text), system-ui, sans-serif',
          fontSize: '14px',
          primaryColor: dark ? '#1E4A3A' : '#FFFFFF',
          primaryTextColor: dark ? '#F1F5F3' : '#113328',
          primaryBorderColor: dark ? '#6E9485' : '#6F877C',
          lineColor: dark ? '#9DB3A9' : '#5A6B63',
          clusterBkg: dark ? '#113328' : '#F3F7F5',
          clusterBorder: dark ? '#2F5445' : '#D3DED9',
          edgeLabelBackground: dark ? '#0A241C' : '#FFFFFF',
        },
      });
      const result = await mermaid.render(id, chart);
      if (live) setSvg(result.svg);
    })().catch((error) => console.error('Could not draw the diagram', error));
    return () => {
      live = false;
    };
  }, [chart, id, resolvedTheme]);

  if (!svg) return <pre className="overflow-x-auto text-sm">{chart}</pre>;
  return (
    <div
      role="img"
      aria-label="Diagram. The text around it describes the same parts."
      className="my-6 overflow-x-auto [&_svg]:mx-auto [&_svg]:h-auto"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
