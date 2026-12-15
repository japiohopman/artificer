import React, { useState, useEffect } from 'react';
import { ALL_ICONS, IconDefinition, SVG_CATEGORIES } from './lib/iconRegistry.generated';

/**
 * Game Icons Registry
 * SVG metadata & public URLs are generated at build time into src/lib/iconRegistry.generated.ts
 * while physical SVG artwork files remain strictly canonical in public/assets/icons/svg/.
 * Raw SVG content is fetched on demand from static public URLs and cached in memory to preserve
 * inline <svg> rendering behavior (color="currentColor", fill, stroke, CSS classes).
 */

export const GAME_ICONS = ALL_ICONS;

export type GameIconName = keyof typeof GAME_ICONS;

export interface GameIconProps extends React.SVGAttributes<SVGElement> {
  name?: string;
  category?: string;
  path?: string;
  size?: number;
  width?: number;
  height?: number;
  color?: string;
  fallbackName?: GameIconName | string;
  title?: string;
}

function resolveIconEntry(name: string, category?: string): IconDefinition | string | undefined {
  const candidates = Array.from(new Set([
    name,
    name.replace(/-/g, '_'),
    name.replace(/_/g, '-')
  ]));

  const categoryIcons = category ? SVG_CATEGORIES[category] : undefined;
  if (categoryIcons) {
    for (const candidate of candidates) {
      if (categoryIcons[candidate]) return categoryIcons[candidate];
    }
  }

  for (const candidate of candidates) {
    if (GAME_ICONS[candidate]) return GAME_ICONS[candidate];
  }

  return undefined;
}

// In-memory cache for fetched SVG inner HTML strings
const svgContentCache = new Map<string, string>();

function cleanSvgInnerHtml(rawContent: string): string {
  let content = rawContent
    .replace(/<\?xml[^>]*\?>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .trim();

  const svgMatch = content.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
  if (svgMatch) {
    content = svgMatch[1].trim();
  }
  return content;
}

export const GameIcon: React.FC<GameIconProps> = ({
  name,
  category,
  path: directPath,
  className,
  size,
  width,
  height,
  color = "currentColor",
  fallbackName,
  title,
  fill,
  stroke,
  strokeWidth,
  style,
  viewBox: customViewBox,
  ...props
}) => {
  let iconEntry: IconDefinition | string | undefined = directPath || (name ? resolveIconEntry(name, category) : undefined);

  if (!iconEntry && fallbackName) {
    iconEntry = resolveIconEntry(fallbackName, category);
  }

  if (!iconEntry) {
    return null;
  }

  const w = width || size || 24;
  const h = height || size || 24;
  const fillColor = fill || color;
  // SVG library assets may declare fill/stroke through --icon-fill and
  // --icon-stroke. Supply those variables at the renderer boundary so legacy
  // white/black fallback values can never override the caller's theme colour.
  const iconStyle = {
    color,
    '--icon-fill': fillColor,
    '--icon-stroke': stroke || color,
    ...style
  } as React.CSSProperties;

  // Support direct SVG path 'd' strings
  if (typeof iconEntry === 'string' && !iconEntry.startsWith('/assets/')) {
    return (
      <svg
        viewBox={customViewBox || "0 0 512 512"}
        width={w}
        height={h}
        fill={fillColor}
        stroke={stroke}
        strokeWidth={strokeWidth}
        className={className}
        style={iconStyle}
        xmlns="http://www.w3.org/2000/svg"
        data-game-tooltip={title}
        aria-label={title}
        {...props}
      >
        <path d={iconEntry} />
      </svg>
    );
  }

  const assetUrl = typeof iconEntry === 'string' ? iconEntry : iconEntry.path;
  const defaultViewBox = (typeof iconEntry === 'object' && iconEntry.viewBox) || "0 0 512 512";
  const viewBox = customViewBox || defaultViewBox;

  const [innerHtml, setInnerHtml] = useState<string | null>(() => {
    return svgContentCache.get(assetUrl) || null;
  });

  useEffect(() => {
    if (!assetUrl) return;

    if (svgContentCache.has(assetUrl)) {
      setInnerHtml(svgContentCache.get(assetUrl)!);
      return;
    }

    let isMounted = true;
    fetch(assetUrl)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then(text => {
        const cleaned = cleanSvgInnerHtml(text);
        svgContentCache.set(assetUrl, cleaned);
        if (isMounted) {
          setInnerHtml(cleaned);
        }
      })
      .catch(err => {
        console.warn(`[GameIcon] Failed to fetch SVG from ${assetUrl}:`, err);
      });

    return () => { isMounted = false; };
  }, [assetUrl]);

  if (!innerHtml) {
    // Render placeholder <svg> shell while async fetch completes
    return (
      <svg
        viewBox={viewBox}
        width={w}
        height={h}
        fill={fillColor}
        stroke={stroke}
        strokeWidth={strokeWidth}
        className={className}
        style={iconStyle}
        xmlns="http://www.w3.org/2000/svg"
        data-game-tooltip={title}
        aria-label={title}
        {...props}
      />
    );
  }

  return (
    <svg
      viewBox={viewBox}
      width={w}
      height={h}
      fill={fillColor}
      stroke={stroke}
      strokeWidth={strokeWidth}
      className={className}
        style={iconStyle}
      xmlns="http://www.w3.org/2000/svg"
      data-game-tooltip={title}
      aria-label={title}
      dangerouslySetInnerHTML={{ __html: innerHtml }}
      {...props}
    />
  );
};

/**
 * Returns an icon component for the given name.
 * Useful for components that expect a Lucide-style icon component.
 * @deprecated Use GameIcon directly with path or specific icon imports.
 */
export function getIcon(category: string, name: string) {
  return (props: any) => <GameIcon category={category} name={name} {...props} />;
}
