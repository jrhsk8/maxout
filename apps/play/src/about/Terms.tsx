/** The Terms page. */

import { termsCopy } from '../copy/terms.js';
import { InfoPage } from './InfoPage.js';

export function Terms() {
  return <InfoPage copy={termsCopy} leadHref="/privacy" testId="view-terms" />;
}
