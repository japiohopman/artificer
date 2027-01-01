import React, { useState, useEffect } from 'react';
import { ChromaKeyImage } from '../../ui/ChromaKeyImage';
import { resolveVisualIdentity } from '../../../lib/inventoryVisuals/visualIdentity';
import {
  getSpriteCellForVisual,
  getSpriteSheetDefinition,
} from '../../../lib/inventoryVisuals/spriteManifest';

/** Authoritative sheet pixel size (all starter sheets are 1024\u00d71024). */
const SHEET_PIXEL_SIZE = 1024;

interface EquipmentSpriteProps {
  itemKey: string | { template?: string; index?: string; id?: string; name?: string };
  ruleset?: '2014' | '2024';
  className?: string;
  alt?: string;
  fallbackUrl?: string;
  style?: React.CSSProperties;
}

export const EquipmentSprite: React.FC<EquipmentSpriteProps> = ({
  itemKey,
  ruleset,
  className = '',
  alt,
  fallbackUrl,
  style
}) => {
  const [hasError, setHasError] = useState(false);

  const visualId = resolveVisualIdentity(itemKey, ruleset);

  let cellMapping = getSpriteCellForVisual(visualId);

  if (cellMapping?.fallbackVisualId) {
    const fallbackMapping = getSpriteCellForVisual(cellMapping.fallbackVisualId);
    if (fallbackMapping) {
      cellMapping = fallbackMapping;
    }
  }

  const isRenderableCell = Boolean(
    cellMapping &&
    cellMapping.status === 'READY' &&
    cellMapping.sheetId &&
    cellMapping.row !== undefined &&
    cellMapping.col !== undefined
  );

  const sheetDefinition = isRenderableCell && cellMapping?.sheetId
    ? getSpriteSheetDefinition(cellMapping.sheetId)
    : undefined;
  const sheetPath = sheetDefinition?.path;

  const isOutOfBounds = isRenderableCell && cellMapping && sheetDefinition
    && cellMapping.row !== undefined && cellMapping.col !== undefined
    ? (
      cellMapping.row < 0 ||
      cellMapping.row >= sheetDefinition.grid.rows ||
      cellMapping.col < 0 ||
      cellMapping.col >= sheetDefinition.grid.cols
    )
    : true;

  useEffect(() => {
    setHasError(false);
  }, [visualId, cellMapping?.sheetId, cellMapping?.row, cellMapping?.col, sheetPath]);

  const altText = alt || (typeof itemKey === 'string' ? itemKey : itemKey?.name || itemKey?.template || 'item');

  // Fallback: full image path — hard-cap chroma work so inventory stays responsive
  if (!isRenderableCell || !cellMapping || cellMapping.row === undefined || cellMapping.col === undefined
      || !sheetDefinition || !sheetPath || isOutOfBounds || hasError) {
    if (fallbackUrl) {
      return (
        <ChromaKeyImage
          src={fallbackUrl}
          alt={altText}
          onError={() => setHasError(true)}
          className={className}
          style={style}
          maxProcessSize={256}
        />
      );
    }
    return null;
  }

  // Use known sheet dimensions — no extra Image() preload per cell
  const cellWidth = SHEET_PIXEL_SIZE / sheetDefinition.grid.cols;
  const cellHeight = SHEET_PIXEL_SIZE / sheetDefinition.grid.rows;

  const crop = {
    sx: cellMapping.col * cellWidth,
    sy: cellMapping.row * cellHeight,
    sw: cellWidth,
    sh: cellHeight,
  };

  return (
    <ChromaKeyImage
      src={sheetPath}
      alt={altText}
      crop={crop}
      onError={() => setHasError(true)}
      className={className}
      style={style}
      maxProcessSize={256}
    />
  );
};
