/** Shows every story in the site's real stylesheet, on the site's background. */

import type { Preview } from '@storybook/react-vite';

import '../src/styles.css';

const preview: Preview = {
  parameters: {
    backgrounds: {
      default: 'app',
      values: [{ name: 'app', value: '#0f1218' }],
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    options: {
      // Colors first, then the pieces made from them.
      storySort: {
        order: [
          'Design system',
          [
            'Foundations',
            'Buttons and controls',
            'Panels and notices',
            'Stats and tables',
            'Identity and chips',
          ],
        ],
      },
    },
  },
};

export default preview;
