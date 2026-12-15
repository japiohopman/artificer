const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSvgContent } = require('./validateSvgIcons.cjs');

const iconPath = 'public/assets/icons/svg/editor/sample.svg';

test('accepts inherited-fill monochrome artwork', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M10 10h100v100H10z"/></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});

test('accepts outline artwork using currentColor', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M10 10h100v100H10z" fill="none" stroke="currentColor"/></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});

test('rejects full-canvas opaque background paths', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M0 0h512v512H0z" fill="#000"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('full-canvas background')));
});

test('recognizes explicit L-command full-canvas rectangle paths', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M0 0L512 0L512 512L0 512Z"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('full-canvas background')));
});

test('accepts a full-canvas path with inherited fill none', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="none"><path d="M0 0h512v512H0z"/></g></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});

test('accepts a full-canvas path with inherited inline fill none', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g style="fill:none"><path d="M0 0L512 0L512 512L0 512Z"/></g></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});

test('rejects an opaque full-canvas path with inherited group fill', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="#111"><path d="M0 0L512 0L512 512L0 512Z"/></g></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('full-canvas background')));
});

test('accepts full-canvas geometry with inherited zero fill opacity', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="currentColor" fill-opacity="0"><rect width="512" height="512"/></g></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});

test('rejects full-canvas opaque rectangles', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect x="0" y="0" width="512" height="512" fill="#fff"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('full-canvas background')));
});

test('rejects hard-coded monochrome colours in editor assets', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M10 10h100v100H10z" fill="#fff"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('hard-coded fill')));
});

test('rejects invalid fill null in every icon category', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M10 10h100v100H10z" fill="null"/></svg>';
  assert.ok(validateSvgContent(svg, 'public/assets/icons/svg/ui/sample.svg').some(message => message.includes('fill="null"')));
});

test('rejects fixed gradient paints in monochrome editor assets', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="gold"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M10 10h100v100H10z" fill="url(#gold)"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('hard-coded fill')));
});

test('rejects embedded stylesheets in monochrome editor assets', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><style>path { fill: #fff; }</style><path d="M10 10h100v100H10z"/></svg>';
  assert.ok(validateSvgContent(svg, iconPath).some(message => message.includes('Embedded <style>')));
});

test('allows a documented multicolour exception but never an opaque canvas background', () => {
  const colourSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M10 10h100v100H10z" fill="#d4af37"/></svg>';
  const exceptions = new Set([iconPath]);
  assert.deepEqual(validateSvgContent(colourSvg, iconPath, { exceptions }), []);

  const backgroundSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#d4af37"/></svg>';
  assert.ok(validateSvgContent(backgroundSvg, iconPath, { exceptions }).some(message => message.includes('full-canvas background')));
});


test('accepts a full-canvas rectangle with inherited fill none', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="none"><rect width="512" height="512"/></g></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});


test('ignores SVG-like markup inside XML comments', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><!-- <rect width="512" height="512" fill="#fff"/> --><path d="M10 10h100v100H10z"/></svg>';
  assert.deepEqual(validateSvgContent(svg, iconPath), []);
});
