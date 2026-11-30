# frozen_string_literal: true

# Adds every font in assets/fonts to the iOS app bundle and registers it in Info.plist
# (UIAppFonts). Idempotent; re-run after adding a font.
#
#   bundle exec ruby scripts/ios/link-fonts.rb

require 'xcodeproj'

ROOT = File.expand_path('../..', __dir__)
PROJECT_PATH = File.join(ROOT, 'ios', 'Saksham.xcodeproj')
PLIST_PATH = File.join(ROOT, 'ios', 'Saksham', 'Info.plist')
FONTS_DIR = File.join(ROOT, 'assets', 'fonts')

project = Xcodeproj::Project.open(PROJECT_PATH)
app = project.targets.find { |t| t.name == 'Saksham' } or raise 'Target Saksham not found'
group = project.main_group['Fonts'] || project.main_group.new_group('Fonts', '../assets/fonts')

fonts = Dir.children(FONTS_DIR).select { |f| f.end_with?('.ttf', '.otf') }.sort
fonts.each do |font|
  ref = group.files.find { |f| f.path == font } || group.new_reference(font)
  next if app.resources_build_phase.files_references.include?(ref)

  app.resources_build_phase.add_file_reference(ref)
end
project.save

plist = Xcodeproj::Plist.read_from_path(PLIST_PATH)
plist['UIAppFonts'] = fonts
Xcodeproj::Plist.write_to_path(plist, PLIST_PATH)

puts "Linked #{fonts.size} fonts: #{fonts.join(', ')}"
