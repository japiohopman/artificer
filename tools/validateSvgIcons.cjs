const fs = require('fs');
const path = require('path');

// Monochrome editor icons inherit the outer GameIcon currentColor.
// Add a relative path only for intentionally multicolour editor artwork,
// and document the semantic reason in docs/ICON_SVG_CONTRACT.md.
const EDITOR_SVG_EXCEPTIONS = new Set([]);

function normalizePath(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/^\.?\//, '');
}

function hasOpaqueFullCanvasBackground(svgContent) {
  const tags = svgContent.match(/<(?:path|rect)\b[^>]*>/gi) || [];
  return tags.some(tag => {
    const pathData = (tag.match(/\bd\s*=\s*(["'])(.*?)\1/i) || [])[2] || '';
    const normalizedPath = pathData.replace(/[\s,]+/g, '').toLowerCase();
    const isFullCanvasPath = normalizedPath === 'm00h512v512h0z';

    if (isFullCanvasPath) {
      return !/\bfill\s*=\s*(["'])(?:none|transparent)\1/i.test(tag);
    }

    if (!/^<rect\b/i.test(tag)) return false;
    const x = (tag.match(/\bx\s*=\s*(["'])(.*?)\1/i) || [])[2] || '0';
    const y = (tag.match(/\by\s*=\s*(["'])(.*?)\1/i) || [])[2] || '0';
    const width = (tag.match(/\bwidth\s*=\s*(["'])(.*?)\1/i) || [])[2];
    const height = (tag.match(/\bheight\s*=\s*(["'])(.*?)\1/i) || [])[2];
    const isCanvasOrigin = Number(x) === 0 && Number(y) === 0;
    const isCanvasSize = (width === '512' || width === '100%') && (height === '512' || height === '100%');
    return isCanvasOrigin && isCanvasSize && !/\bfill\s*=\s*(["'])(?:none|transparent)\1/i.test(tag);
  });
}

function collectPaintValues(svgContent, attributeName) {
  const values = [];
  const attributePattern = new RegExp("\\b" + attributeName + "\\s*=\\s*([\"'])(.*?)\\1", "gi");
  for (const match of svgContent.matchAll(attributePattern)) values.push(match[2].trim());

  const stylePattern = /\bstyle\s*=\s*(["'])(.*?)\1/gi;
  for (const match of svgContent.matchAll(stylePattern)) {
    const declarations = match[2].split(';');
    declarations.forEach(declaration => {
      const pair = declaration.split(':');
      if (pair.length < 2) return;
      if (pair[0].trim().toLowerCase() === attributeName.toLowerCase()) {
        values.push(pair.slice(1).join(':').trim());
      }
    });
  }
  return values;
}

function isThemeSafePaint(value) {
  const normalized = value.toLowerCase().replace(/\s+/g, '');
  return normalized === 'none' ||
    normalized === 'currentcolor' ||
    normalized === 'transparent';
}

/**
 * Validates one SVG string.
 * options.exceptions can be supplied by tests; production uses the explicit
 * EDITOR_SVG_EXCEPTIONS allow-list above.
 */
function validateSvgContent(svgContent, filePath, options = {}) {
  const errors = [];
  const normalizedPath = normalizePath(filePath);
  const isEditorIcon = normalizedPath.includes('/editor/') || normalizedPath.startsWith('editor/');
  const exceptions = options.exceptions || EDITOR_SVG_EXCEPTIONS;
  const isColorException = exceptions.has(normalizedPath);

  if (typeof svgContent !== 'string' || !/<svg\b/i.test(svgContent) || !/<\/svg>/i.test(svgContent)) {
    errors.push('SVG must contain a complete <svg> root element.');
    return errors;
  }

  if (/\bfill\s*=\s*(["'])\s*null\s*\1/i.test(svgContent)) {
    errors.push('Invalid fill="null" attribute; omit fill to inherit currentColor or use a valid SVG paint value.');
  }

  if (!isEditorIcon) return errors;

  if (hasOpaqueFullCanvasBackground(svgContent)) {
    errors.push('Opaque full-canvas background geometry is not allowed in monochrome editor icons.');
  }

  if (!isColorException) {
    for (const attributeName of ['fill', 'stroke']) {
      const hardCoded = collectPaintValues(svgContent, attributeName).filter(value => !isThemeSafePaint(value));
      if (hardCoded.length > 0) {
        errors.push('Monochrome editor icons must inherit currentColor; found hard-coded ' +
          attributeName + ' paint: ' + [...new Set(hardCoded)].join(', ') + '.');
      }
    }
  }

  return errors;
}

function walkSvgFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkSvgFiles(fullPath));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) files.push(fullPath);
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function validateSvgDirectory(iconsDirectory) {
  const errors = [];
  for (const filePath of walkSvgFiles(iconsDirectory)) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relativePath = normalizePath(path.join('public/assets/icons/svg', path.relative(iconsDirectory, filePath)));
    validateSvgContent(content, relativePath).forEach(message => {
      errors.push({ file: relativePath, message });
    });
  }
  return errors;
}

module.exports = {
  EDITOR_SVG_EXCEPTIONS,
  hasOpaqueFullCanvasBackground,
  validateSvgContent,
  validateSvgDirectory
};
