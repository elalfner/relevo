import { mount } from '@vue/test-utils';
import { expect, test } from 'vitest';
import { createI18n } from 'vue-i18n';
import WindowWidth from '../src/components/WindowWidth.vue';

test('shows the width of the window and follows a resize', async () => {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { window: { width: 'Window width: {width}' } } } });
  const wrapper = mount(WindowWidth, { global: { plugins: [i18n] } });
  expect(wrapper.text()).toBe(`Window width: ${window.innerWidth}`);
  window.innerWidth = 500;
  window.dispatchEvent(new Event('resize'));
  await wrapper.vm.$nextTick();
  expect(wrapper.text()).toBe('Window width: 500');
});
