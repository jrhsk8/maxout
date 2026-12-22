/** The Privacy page. */

import { privacyCopy } from '../copy/privacy.js';
import { InfoPage } from './InfoPage.js';

export function Privacy() {
  return <InfoPage copy={privacyCopy} leadHref="/terms" testId="view-privacy" />;
}
