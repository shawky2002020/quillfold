import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.quillfold.notebook',
  appName: 'Quillfold',
  webDir: 'dist',
  android: { allowMixedContent: false },
};

export default config;
