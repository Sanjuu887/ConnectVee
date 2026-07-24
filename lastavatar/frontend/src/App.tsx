import { useState, useEffect, useRef } from 'react';
import { AvatarViewer } from './components/AvatarViewer';
import { fetchMapping, getAnimationUrl } from './utils/api';
import { normalizeText } from './utils/textProcessor';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import './App.css';

function App() {
  const [mapping, setMapping] = useState<{ [key: string]: string }>({});
  const [inputText, setInputText] = useState("");
  const [playlist, setPlaylist] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const { isListening, transcript, startListening, stopListening } = useSpeechRecognition();

  const lastProcessedRef = useRef(0);

  useEffect(() => {
    if (transcript) {
      setInputText(transcript);

      // Real-time processing strategy:
      // 1. Tokenize entire transcript
      const allTokens = normalizeText(transcript, Object.keys(mapping));

      // 2. Process new tokens from the last position
      let currentIndex = lastProcessedRef.current;
      const newCommands: string[] = [];

      while (currentIndex < allTokens.length) {
        const token = allTokens[currentIndex];
        const isKnownSign = !!mapping[token];
        const isLastToken = currentIndex === allTokens.length - 1;

        if (isKnownSign) {
          // It's a valid sign, play immediately
          newCommands.push(getAnimationUrl(mapping[token]));
          currentIndex++;
        } else {
          // It's NOT a sign. 
          if (!isLastToken) {
            // If it's not the last token, it's a "finished" word that we don't know. 
            // Skip it and move on.
            currentIndex++;
          } else {
            // It's the last token and unknown. 
            // It might be an incomplete word (e.g., "he" -> "hello").
            // Wait for more context (next update).
            break;
          }
        }
      }

      // 3. Update state if we found valid commands or advanced index
      if (newCommands.length > 0) {
        setPlaylist(prev => [...prev, ...newCommands]);
        setIsPlaying(true);
      }

      // Update ref to where we stopped
      lastProcessedRef.current = currentIndex;

    } else {
      // Reset when transcript is empty
      lastProcessedRef.current = 0;
    }
  }, [transcript, mapping]);

  useEffect(() => {
    fetchMapping().then(setMapping);
  }, []);

  const handlePlay = () => {
    if (!inputText.trim()) return;

    const words = normalizeText(inputText, Object.keys(mapping));
    const paths = words
      .map(word => mapping[word])
      .filter(path => !!path) // Filter found words
      .map(path => getAnimationUrl(path)); // Convert to full URL

    if (paths.length > 0) {
      setPlaylist(paths);
      setIsPlaying(true);
    } else {
      alert("No matching animations found for these words.");
    }
  };

  return (
    <div className="app-container">
      <AvatarViewer
        playlist={playlist}
        onComplete={() => setIsPlaying(false)}
      />

      <div className="ui-overlay">
        <div className="input-group">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type text to sign (e.g., 'hello you')..."
            onKeyDown={(e) => e.key === 'Enter' && handlePlay()}
          />
          <button onClick={handlePlay} disabled={isPlaying}>
            {isPlaying ? 'Playing...' : 'Translate'}
          </button>

          <button
            onClick={isListening ? stopListening : startListening}
            className={`mic-button ${isListening ? 'listening' : ''}`}
            title="Click to Speak"
          >
            {isListening ? '🛑' : '🎤'}
          </button>
        </div>
        <div className="status-bar">
          {Object.keys(mapping).length > 0
            ? `${Object.keys(mapping).length} signs loaded`
            : "Loading mapping..."}
        </div>
      </div>
    </div >
  );
}

export default App;
