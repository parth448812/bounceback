/**
 * The privacy policy's points, shown in Settings › Privacy and copied word for word into
 * PRIVACY.md (UI-48), so the in-app page and the public policy can't drift (QA-T4-05).
 */
export const PRIVACY_URL = 'https://github.com/parth448812/bounceback/blob/main/PRIVACY.md';

export const PRIVACY_SUMMARY =
  'Bounceback collects no personal data. Nothing you do in the game is sent to us.';

export interface PrivacyPoint {
  readonly title: string;
  readonly text: string;
}

export const PRIVACY_POINTS: readonly PrivacyPoint[] = [
  {
    title: 'No accounts',
    text: 'You never make an account with us. Game Center is optional: Apple handles that sign-in and those scores, and we never receive them.',
  },
  {
    title: 'No internet use by the game',
    text: "All game content is in the app. Only Apple's own services, in-app purchases and Game Center, talk to Apple.",
  },
  {
    title: 'Purchases go through Apple',
    text: 'Apple takes the payment. We never see your name, payment details or Apple Account.',
  },
  {
    title: 'No analytics, tracking or ads',
    text: 'The app has no analytics, no tracking and no ads, and no third-party code that collects data.',
  },
  {
    title: 'Your data stays with you',
    text: 'Progress and settings are kept on your device and in your own device backups. Deleting the app deletes them.',
  },
  {
    title: 'Export save',
    text: 'Export save makes a text code that goes only where you paste it.',
  },
];
