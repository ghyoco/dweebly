Pod::Spec.new do |s|
  s.name           = 'ApplePencilView'
  s.version        = '1.0.0'
  s.summary        = 'Native iPad Apple Pencil touch view with hardware palm rejection and 240Hz coalesced touches'
  s.description    = 'Expo native view capturing Apple Pencil strokes with hardware palm rejection, force pressure, and 240Hz coalesced samples.'
  s.author         = 'Japun'
  s.homepage       = 'https://github.com/gyo/japun'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
