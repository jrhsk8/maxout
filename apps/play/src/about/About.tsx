/** The About page. */

import { aboutCopy } from '../copy/about.js';
import { InfoPage } from './InfoPage.js';

export function About() {
  return (
    <InfoPage
      copy={aboutCopy}
      leadHref="/help"
      testId="view-about"
      externalHref={import.meta.env.VITE_FEEDBACK_URL as string | undefined}
    />
  );
}
