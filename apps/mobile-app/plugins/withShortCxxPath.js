const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// short-cxx-staging-windows';
const ANCHOR = 'apply plugin: "expo-root-project"';
const SHORT_CXX_BLOCK = `${MARKER}
subprojects { sub ->
  ["com.android.application", "com.android.library"].each { pluginId ->
    sub.plugins.withId(pluginId) {
      def androidComponents = sub.extensions.findByName("androidComponents")
      if (androidComponents != null) {
        androidComponents.finalizeDsl { ext ->
          def cmakeExt = ext.externalNativeBuild?.cmake
          if (cmakeExt != null) {
            cmakeExt.buildStagingDirectory = new File(System.getProperty("user.home"), ".cxx-spw/\${sub.name}")
          }
        }
      }
    }
  }
}
`;

module.exports = function withShortCxxPath(config) {
  return withProjectBuildGradle(config, (cfg) => {
    const contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) {
      return cfg;
    }
    if (contents.includes(ANCHOR)) {
      cfg.modResults.contents = contents.replace(ANCHOR, `${SHORT_CXX_BLOCK}\n${ANCHOR}`);
    } else {
      cfg.modResults.contents = `${SHORT_CXX_BLOCK}\n${contents}`;
    }
    return cfg;
  });
};
