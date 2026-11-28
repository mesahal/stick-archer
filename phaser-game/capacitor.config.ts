import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mdsahal.stickarcher',
  appName: 'Stick Archer',
  webDir: 'dist',
  android: { backgroundColor: '#1d4fb8' },
  plugins: {
    // Native Google account picker; the JS Firebase SDK does the actual sign-in (skipNativeAuth).
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] },
  },
};

export default config;
