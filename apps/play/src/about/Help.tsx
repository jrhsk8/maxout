/** The Help page. */

import { helpCopy } from '../copy/help.js';
import { InfoPage } from './InfoPage.js';

export function Help() {
  return (
    <InfoPage
      copy={helpCopy}
      leadHref="/about"
      testId="view-help"
      externalHref={import.meta.env.VITE_FEEDBACK_URL as string | undefined}
    />
  );
}
