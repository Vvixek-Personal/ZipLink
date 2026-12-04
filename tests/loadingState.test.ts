import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LoadingState, { type LoadingVariant } from '../src/components/LoadingState.tsx';

const render = (props: Parameters<typeof LoadingState>[0] = {}) =>
  renderToStaticMarkup(createElement(LoadingState, props));

test('loader defaults to Drive with nine square pixels and an elapsed timer', () => {
  const html = render();
  assert.equal((html.match(/loading-state-pixel/g) ?? []).length, 9);
  assert.match(html, /Churning/);
  assert.match(html, /0\.0s/);
  assert.match(html, /pixel-on 650ms/);
  assert.doesNotMatch(html, /<video/);
  assert.match(html, /role="status"/);
  assert.match(html, /aria-hidden="true" class="font-mono/);
});

test('Dots uses round pixels and Orbit keeps its center dim', () => {
  assert.equal((render({ variant: 'Dots' }).match(/rounded-full/g) ?? []).length, 9);
  const orbit = render({ variant: 'Orbit' });
  assert.equal((orbit.match(/pixel-on 950ms/g) ?? []).length, 8);
  assert.match(orbit, /opacity:0\.07;animation:none/);
});

test('custom labels are escaped and unknown runtime variants fall back to Drive', () => {
  const html = render({ label: '<Loading files>', variant: 'unknown' as LoadingVariant });
  assert.match(html, /&lt;Loading files&gt;/);
  assert.match(html, /pixel-on 650ms/);
});

test('Surfer renders a muted inline looping video and accepts a custom source', () => {
  const html = render({ variant: 'Surfer', videoSrc: '/custom.mp4' });
  assert.match(html, /Subway surfing/);
  assert.match(html, /<video[^>]*src="\/custom.mp4"/);
  assert.match(html, /autoPlay=""/);
  assert.match(html, /muted=""/);
  assert.match(html, /loop=""/);
  assert.match(html, /playsInline=""/);
  assert.match(render({ variant: 'Surfer' }), /subway-surfers-min\.mp4/);
});
