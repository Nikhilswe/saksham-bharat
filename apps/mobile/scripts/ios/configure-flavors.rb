# frozen_string_literal: true

# Creates the dev / staging / prod build configurations and shared schemes for the
# iOS app. Idempotent: safe to re-run after an RN upgrade regenerates the project.
#
#   bundle exec ruby scripts/ios/configure-flavors.rb
#
# Configuration -> env file mapping lives in ios/Podfile (react-native-config).
# See docs/native.md.

require 'fileutils'
require 'xcodeproj'

ROOT = File.expand_path('../..', __dir__)
PROJECT_PATH = File.join(ROOT, 'ios', 'Saksham.xcodeproj')
TARGET = 'Saksham'
BASE_BUNDLE_ID = 'in.sakshambharat.app'

FLAVORS = {
  'Dev' => { suffix: '.dev', name: 'Saksham Dev', env: '.env.dev', scheme: 'Saksham-Dev' },
  'Staging' => { suffix: '.staging', name: 'Saksham Staging', env: '.env.staging',
                 scheme: 'Saksham-Staging' },
  # Prod keeps Xcode's default Debug/Release names so tooling defaults still work.
  nil => { suffix: '', name: 'Saksham', env: '.env.prod', scheme: 'Saksham' },
}.freeze

ENV_CHECK_PHASE = '[Saksham] Check env file'
ENV_CHECK_SCRIPT = <<~SH
  # react-native-config silently falls back to .env when the selected file is
  # missing, which could ship the wrong environment. Fail instead.
  if [ ! -f "${SRCROOT}/../${SAKSHAM_ENVFILE}" ]; then
    echo "error: Missing ${SAKSHAM_ENVFILE}. Run 'pnpm env:setup' first."
    exit 1
  fi
SH

def config_name(base, flavor)
  flavor ? "#{base}-#{flavor}" : base
end

# Duplicates `source` into `name` on a configuration list unless it already exists.
def ensure_config(project, list_owner, source_name, name)
  existing = list_owner.build_configurations.find { |c| c.name == name }
  return existing if existing

  source = list_owner.build_configurations.find { |c| c.name == source_name }
  raise "No #{source_name} configuration on #{list_owner}" unless source

  copy = project.new(Xcodeproj::Project::Object::XCBuildConfiguration)
  copy.name = name
  copy.build_settings = Marshal.load(Marshal.dump(source.build_settings))
  copy.base_configuration_reference = source.base_configuration_reference
  list_owner.build_configuration_list.build_configurations << copy
  copy
end

project = Xcodeproj::Project.open(PROJECT_PATH)
app = project.targets.find { |t| t.name == TARGET } or raise "Target #{TARGET} not found"

FLAVORS.each do |flavor, cfg|
  %w[Debug Release].each do |base|
    name = config_name(base, flavor)
    ensure_config(project, project, base, name)
    project.targets.each { |t| ensure_config(project, t, base, name) }

    # RN's pod install (react_native_pods.rb) adds Swift's DEBUG condition only to a
    # configuration named exactly "Debug". Without it, `#if DEBUG` in SceneDelegate is
    # false and Debug-Dev/Debug-Staging look for an embedded bundle instead of Metro.
    if base == 'Debug'
      project.build_configurations.find { |c| c.name == name }
             .build_settings['SWIFT_ACTIVE_COMPILATION_CONDITIONS'] = ['$(inherited)', 'DEBUG']
    end

    settings = app.build_configurations.find { |c| c.name == name }.build_settings
    settings['PRODUCT_BUNDLE_IDENTIFIER'] = "#{BASE_BUNDLE_ID}#{cfg[:suffix]}"
    settings['APP_DISPLAY_NAME'] = cfg[:name]
    settings['SAKSHAM_ENVFILE'] = cfg[:env]
  end
end

phase = app.shell_script_build_phases.find { |p| p.name == ENV_CHECK_PHASE }
unless phase
  phase = app.new_shell_script_build_phase(ENV_CHECK_PHASE)
  # Run first, before any compilation.
  app.build_phases.move(phase, 0)
end
phase.shell_script = ENV_CHECK_SCRIPT
# A guard has no outputs; run it on every build on purpose.
phase.always_out_of_date = '1'

project.save

# Info.plist reads the display name from build settings.
plist_path = File.join(ROOT, 'ios', TARGET, 'Info.plist')
plist = Xcodeproj::Plist.read_from_path(plist_path)
plist['CFBundleDisplayName'] = '$(APP_DISPLAY_NAME)'
Xcodeproj::Plist.write_to_path(plist, plist_path)

# Shared schemes, one per flavor, derived from the template scheme.
schemes_dir = Xcodeproj::XCScheme.shared_data_dir(PROJECT_PATH)
template = File.join(schemes_dir, "#{TARGET}.xcscheme")
FLAVORS.each do |flavor, cfg|
  scheme = Xcodeproj::XCScheme.new(template)
  debug = config_name('Debug', flavor)
  release = config_name('Release', flavor)
  scheme.launch_action.build_configuration = debug
  scheme.test_action.build_configuration = debug
  scheme.analyze_action.build_configuration = debug
  scheme.profile_action.build_configuration = release
  scheme.archive_action.build_configuration = release
  scheme.save_as(PROJECT_PATH, cfg[:scheme], true)
end

puts 'iOS flavors configured: ' +
     FLAVORS.values.map { |c| c[:scheme] }.join(', ')
