// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { Alert, Button } from 'frappe-ui';

enableAutoUnmount(afterEach);

const collectVueFiles = (dir: string): string[] => {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectVueFiles(fullPath));
    } else if (entry.name.endsWith('.vue')) {
      results.push(fullPath);
    }
  }
  return results;
};

describe('frappe-ui Alert contract', () => {
  it('renders description, #actions slot, and emits dismiss', async () => {
    const wrapper = mount(Alert, {
      props: {
        title: 'Update Available',
        description: 'v1.2.3',
        dismissible: true,
        theme: 'blue',
      },
      slots: {
        actions: () => mount(Button, { props: { label: 'Download' } }).element.outerHTML,
      },
    });

    expect(wrapper.text()).toContain('Update Available');
    expect(wrapper.text()).toContain('v1.2.3');
    expect(wrapper.find('[data-slot="actions"]').exists()).toBe(true);

    await wrapper.get('[data-slot="dismiss"]').trigger('click');
    expect(wrapper.emitted('dismiss')).toHaveLength(1);
  });

  it('prevents unsupported Alert props, slots, or events across renderer SFCs', () => {
    const rendererDir = path.resolve(process.cwd(), 'src/renderer');
    const files = collectVueFiles(rendererDir);
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const alertBlocks = content.match(/<Alert\b[\s\S]*?(?:<\/Alert>|\/>)/g) ?? [];
      for (const block of alertBlocks) {
        const openingTag = block.match(/<Alert\b[\s\S]*?>/)?.[0] ?? block;
        const rel = path.relative(process.cwd(), file);
        if (/\bvariant\s*=/.test(openingTag)) {
          violations.push(`${rel}: unsupported Alert prop "variant"`);
        }
        if (/@update:dismissed\b/.test(openingTag)) {
          violations.push(`${rel}: unsupported Alert event "@update:dismissed" (use "@dismiss")`);
        }
        if (/#footer\b|v-slot:footer\b/.test(block)) {
          violations.push(`${rel}: unsupported Alert slot "#footer" (use "#description" / "#actions")`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
