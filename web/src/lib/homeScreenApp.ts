// Whether Leeway is the app added to an iPhone or iPad's Home Screen. Pages
// it opens elsewhere (a bank's sign-in among them) go to Safari, which keeps
// its own storage and has no way back into the app.

import { browserEnvironment, isAppleMobile } from './push'

/** True when Leeway was opened from the Home Screen of an iPhone or iPad. */
export function isAppleHomeScreenApp(): boolean {
  const env = browserEnvironment()
  return env.standalone && isAppleMobile(env)
}
