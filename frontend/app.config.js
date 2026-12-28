module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'Japun uses the microphone when you tap Speak in Daily Words.',
        speechRecognitionPermission: 'Japun transcribes your Japanese reading to check it against the word.',
      },
    ],
  ],
});
