import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useWritingOptions, WritingSession } from '../src/components/WritingSession';

export default function WriteScreen() {
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const options = useWritingOptions();
  return <WritingSession itemId={itemId} options={options} />;
}
