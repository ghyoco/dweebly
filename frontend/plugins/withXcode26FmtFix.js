const { withPodfile } = require('expo/config-plugins');

const MARKER = '# Japun Xcode 26 fmt consteval fix';

const PODFILE_PATCH = `
    ${MARKER}
    installer.pods_project.targets.each do |target|
      next unless target.name == 'fmt'
      target.build_configurations.each do |build_cfg|
        build_cfg.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
        defs = build_cfg.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] || ['$(inherited)']
        defs = [defs] unless defs.is_a?(Array)
        defs << 'FMT_USE_CONSTEVAL=0' unless defs.include?('FMT_USE_CONSTEVAL=0')
        build_cfg.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = defs
      end
    end

    fmt_base = File.join(installer.sandbox.root, 'fmt', 'include', 'fmt', 'base.h')
    if File.exist?(fmt_base)
      content = File.read(fmt_base)
      patched = content.gsub(/#\\s*define\\s+FMT_USE_CONSTEVAL\\s+1\\b/, '# define FMT_USE_CONSTEVAL 0')
      if patched != content
        File.chmod(0644, fmt_base)
        File.write(fmt_base, patched)
      end
    end
`;

function injectIntoPostInstall(contents) {
  if (contents.includes(MARKER)) return contents;
  const anchor = /react_native_post_install\([\s\S]*?\n\s*\)/m;
  if (!anchor.test(contents)) {
    throw new Error('withXcode26FmtFix: could not find react_native_post_install(...) in Podfile');
  }
  return contents.replace(anchor, (match) => `${match}\n${PODFILE_PATCH}`);
}

module.exports = function withXcode26FmtFix(config) {
  return withPodfile(config, (cfg) => {
    cfg.modResults.contents = injectIntoPostInstall(cfg.modResults.contents);
    return cfg;
  });
};
