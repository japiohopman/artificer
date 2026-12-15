const fs = require('fs');
const path = require('path');

// Monochrome editor icons inherit the outer GameIcon currentColor.
// Add a relative path only for intentionally multicolour editor artwork,
// and document the semantic reason in docs/ICON_SVG_CONTRACT.md.
const EDITOR_SVG_EXCEPTIONS = new Set([]);

function normalizePath(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/^\.?\//, '');
}

function parseAttributes(tag) {
  const attributes = {};
  const pattern = /([^\s=]+)\s*=\s*(["'])(.*?)\2/g;
  for (const match of tag.matchAll(pattern)) {
    attributes[match[1].toLowerCase()] = match[3];
  }
  return attributes;
}

function parseStyleDeclarations(style) {
  const declarations = {};
  for (const declaration of String(style || '').split(';')) {
    const separator = declaration.indexOf(':');
    if (separator < 0) continue;
    const name = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();
    if (name) declarations[name] = value;
  }
  return declarations;
}

function effectiveProperty(attributes, declarations, property, inheritedValue) {
  if (Object.prototype.hasOwnProperty.call(declarations, property)) {
    return declarations[property];
  }
  if (Object.prototype.hasOwnProperty.call(attributes, property)) {
    return attributes[property];
  }
  return inheritedValue;
}

function isTransparentPaint(fill, fillOpacity, opacity) {
  const normalizedFill = String(fill || '').toLowerCase().replace(/\s+/g, '');
  if (normalizedFill === 'none' || normalizedFill === 'transparent') return true;

  const parseOpacity = value => {
    if (value === undefined || value === null || value === '') return 1;
    const normalized = String(value).trim();
    const number = normalized.endsWith('%')
      ? Number(normalized.slice(0, -1)) / 100
      : Number(normalized);
    return Number.isFinite(number) ? number : 1;
  };

  return parseOpacity(fillOpacity) === 0 || opacity === 0;
}

function isFullCanvasRectanglePath(pathData) {
  const tokens = String(pathData || '').match(/[a-zA-Z]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi) || [];
  if (tokens.length === 0) return false;

  let index = 0;
  let command = null;
  let x = 0;
  let y = 0;
  let subpathStart = null;
  let points = [];

  const isCommand = token => /^[a-z]$/i.test(token);
  const closeSubpath = () => {
    if (!subpathStart || points.length < 4) return false;
    const unique = new Set(points.map(point => point[0] + ',' + point[1]));
    if (unique.size !== 4) return false;
    const expected = new Set(['0,0', '512,0', '512,512', '0,512']);
    return [...unique].every(point => expected.has(point));
  };

  while (index < tokens.length) {
    if (isCommand(tokens[index])) {
      command = tokens[index++];
      if (command.toLowerCase() === 'z') {
        if (subpathStart) {
          points.push(subpathStart);
          if (closeSubpath()) return true;
          x = subpathStart[0];
          y = subpathStart[1];
        }
        command = null;
        subpathStart = null;
        points = [];
        continue;
      }
    }

    if (!command) return false;
    if (index >= tokens.length || isCommand(tokens[index])) continue;

    const relative = command === command.toLowerCase();
    const operation = command.toUpperCase();
    let nextX = x;
    let nextY = y;

    if (operation === 'M' || operation === 'L') {
      if (index + 1 >= tokens.length || isCommand(tokens[index + 1])) return false;
      const a = Number(tokens[index++]);
      const b = Number(tokens[index++]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      nextX = relative ? x + a : a;
      nextY = relative ? y + b : b;
      if (operation === 'M') {
        subpathStart = [nextX, nextY];
        points = [subpathStart];
        command = relative ? 'l' : 'L';
      } else {
        points.push([nextX, nextY]);
      }
    } else if (operation === 'H') {
      const a = Number(tokens[index++]);
      if (!Number.isFinite(a)) return false;
      nextX = relative ? x + a : a;
      points.push([nextX, nextY]);
    } else if (operation === 'V') {
      const a = Number(tokens[index++]);
      if (!Number.isFinite(a)) return false;
      nextY = relative ? y + a : a;
      points.push([nextX, nextY]);
    } else {
      // Only line-based rectangle paths are interpreted as canvas backgrounds.
      return false;
    }

    x = nextX;
    y = nextY;
  }

  return false;
}

function extractXmlTags(xmlContent) {
  const source = String(xmlContent || '');
  const tags = [];
  let cursor = 0;

  while (cursor < source.length) {
    const opening = source.indexOf('<', cursor);
    if (opening < 0) break;

    if (source.startsWith('<!--', opening)) {
      const commentEnd = source.indexOf('-->', opening + 4);
      if (commentEnd < 0) break;
      cursor = commentEnd + 3;
      continue;
    }

    if (source.startsWith('<![CDATA[', opening)) {
      const cdataEnd = source.indexOf(']]>', opening + 9);
      if (cdataEnd < 0) break;
      cursor = cdataEnd + 3;
      continue;
    }

    if (source.startsWith('<?', opening)) {
      const processingEnd = source.indexOf('?>', opening + 2);
      if (processingEnd < 0) break;
      cursor = processingEnd + 2;
      continue;
    }

    let tagEnd = opening + 1;
    let quote = null;
    for (; tagEnd < source.length; tagEnd++) {
      const character = source[tagEnd];
      if (quote !== null) {
        if (character === quote) quote = null;
      } else if (character === '"' || character === "'") {
        quote = character;
      } else if (character === '>') {
        break;
      }
    }

    if (tagEnd >= source.length) break;

    const tag = source.slice(opening, tagEnd + 1);
    if (/^<\/?[a-z][\w:-]*\b/i.test(tag)) tags.push(tag);
    cursor = tagEnd + 1;
  }

  return tags;
}

function hasOpaqueFullCanvasBackground(svgContent) {
  const stack = [];

  for (const tag of extractXmlTags(svgContent)) {
    const tagMatch = tag.match(/^<\/?([a-z][\w:-]*)\b/i);
    if (!tagMatch) continue;
    const name = tagMatch[1].toLowerCase();
    const isClosing = /^<\//.test(tag);

    if (isClosing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        const popped = stack.pop();
        if (popped.name === name) break;
      }
      continue;
    }

    const attributes = parseAttributes(tag);
    const declarations = parseStyleDeclarations(attributes.style);
    const parent = stack.length ? stack[stack.length - 1] : {
      name: '',
      fill: 'black',
      fillOpacity: '1',
      opacity: 1
    };

    const fill = effectiveProperty(attributes, declarations, 'fill', parent.fill);
    const fillOpacity = effectiveProperty(attributes, declarations, 'fill-opacity', parent.fillOpacity);
    const localOpacity = effectiveProperty(attributes, declarations, 'opacity', '1');
    const opacityText = String(localOpacity).trim();
    const parsedOpacity = opacityText.endsWith('%')
      ? Number(opacityText.slice(0, -1)) / 100
      : Number(opacityText);
    const opacity = parent.opacity * (Number.isFinite(parsedOpacity) ? parsedOpacity : 1);

    if (name === 'path' || name === 'rect') {
      let isCanvasGeometry = false;
      if (name === 'path') {
        isCanvasGeometry = isFullCanvasRectanglePath(attributes.d);
      } else {
        const x = attributes.x === undefined ? 0 : Number(attributes.x);
        const y = attributes.y === undefined ? 0 : Number(attributes.y);
        const width = attributes.width;
        const height = attributes.height;
        isCanvasGeometry =
          x === 0 && y === 0 &&
          (width === '512' || width === '100%') &&
          (height === '512' || height === '100%');
      }

      if (isCanvasGeometry && !isTransparentPaint(fill, fillOpacity, opacity)) return true;
    }

    if (!/\/\s*>$/.test(tag)) {
      stack.push({ name, fill, fillOpacity, opacity });
    }
  }

  return false;
}

function collectPaintValues(svgContent, attributeName) {
  const values = [];
  for (const tag of extractXmlTags(svgContent)) {
    if (/^<\//.test(tag)) continue;
    const attributes = parseAttributes(tag);
    if (attributes[attributeName] !== undefined) values.push(attributes[attributeName].trim());

    const declarations = parseStyleDeclarations(attributes.style);
    if (declarations[attributeName]) values.push(declarations[attributeName]);
  }
  return values;
}

function isThemeSafePaint(value) {
  const normalized = value.toLowerCase().replace(/\s+/g, '');
  return normalized === 'none' ||
    normalized === 'currentcolor' ||
    normalized === 'transparent' ||
    normalized === 'inherit';
}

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

  const themeVariablePattern = /var\(\s*--icon-(fill|stroke)\s*,\s*([^)]*?)\s*\)/gi;
  for (const match of svgContent.matchAll(themeVariablePattern)) {
    if (!isThemeSafePaint(match[2])) {
      errors.push('SVG theme variables must use inherited/currentColor fallbacks; found --icon-' +
        match[1] + ' fallback: ' + match[2].trim() + '.');
    }
  }

  if (hasOpaqueFullCanvasBackground(svgContent)) {
    errors.push('Opaque full-canvas background geometry is not allowed in icon assets.');
  }

  if (!isEditorIcon) return errors;

  if (!isColorException) {
    if (/<style\b/i.test(svgContent)) {
      errors.push('Embedded <style> elements are not allowed in monochrome editor icons; use theme-safe presentation attributes or inline styles.');
    }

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
