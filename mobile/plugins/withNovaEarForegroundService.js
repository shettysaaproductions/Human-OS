const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Expo Config Plugin to ensure FOREGROUND_SERVICE_MICROPHONE and
 * NovaEarForegroundService are automatically injected into AndroidManifest.xml
 * during expo prebuild / EAS Build.
 */
module.exports = function withNovaEarForegroundService(config) {
  return withAndroidManifest(config, async (config) => {
    const androidManifest = config.modResults.manifest;

    // 1. Ensure uses-permission FOREGROUND_SERVICE_MICROPHONE
    if (!androidManifest['uses-permission']) {
      androidManifest['uses-permission'] = [];
    }

    const hasMicPermission = androidManifest['uses-permission'].some(
      (perm) => perm.$?.['android:name'] === 'android.permission.FOREGROUND_SERVICE_MICROPHONE'
    );

    if (!hasMicPermission) {
      androidManifest['uses-permission'].push({
        $: {
          'android:name': 'android.permission.FOREGROUND_SERVICE_MICROPHONE',
        },
      });
    }

    // 2. Ensure service tag in application
    const application = androidManifest.application?.[0];
    if (application) {
      if (!application.service) {
        application.service = [];
      }

      const hasService = application.service.some(
        (srv) => srv.$?.['android:name'] === '.NovaEarForegroundService'
      );

      if (!hasService) {
        application.service.push({
          $: {
            'android:name': '.NovaEarForegroundService',
            'android:enabled': 'true',
            'android:exported': 'false',
            'android:foregroundServiceType': 'microphone',
          },
        });
      }
    }

    return config;
  });
};
