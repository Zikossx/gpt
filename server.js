const express = require('express');
const { GoogleGenAI } = require('@google/genai');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static('public'));

// Initialize Gemini client
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Available emotions for TTS
const EMOTIONS = [
  { id: 'excited', label: 'Excited', icon: '🎉' },
  { id: 'sad', label: 'Sad', icon: '😢' },
  { id: 'angry', label: 'Angry', icon: '😠' },
  { id: 'happy', label: 'Happy', icon: '😊' },
  { id: 'fearful', label: 'Fearful', icon: '😨' },
  { id: 'surprised', label: 'Surprised', icon: '😲' },
  { id: 'calm', label: 'Calm', icon: '😌' },
  { id: 'serious', label: 'Serious', icon: '😐' },
  { id: 'whisper', label: 'Whisper', icon: '🤫' },
  { id: 'cheerful', label: 'Cheerful', icon: '😄' }
];

// Get available emotions
app.get('/api/emotions', (req, res) => {
  res.json(EMOTIONS);
});

// Generate TTS with emotion
app.post('/api/generate-speech', async (req, res) => {
  try {
    const { text, emotion } = req.body;

    if (!text || !emotion) {
      return res.status(400).json({ error: 'Text and emotion are required' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY not configured. Please add it to your .env file.' });
    }

    // Format text with emotion instruction
    const emotionLabel = EMOTIONS.find(e => e.id === emotion)?.label || emotion;
    const formattedText = `(${emotionLabel}: "${text}")`;

    console.log(`Generating speech for: ${formattedText}`);

    // Use Gemini 2.5 Pro Preview TTS
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-preview-tts',
      contents: [{ parts: [{ text: formattedText }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: 'Kore'
            }
          }
        }
      }
    });

    // Extract audio data from response
    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;

    if (!audioData) {
      console.error('No audio data in response:', JSON.stringify(response, null, 2));
      return res.status(500).json({ error: 'No audio data returned from Gemini' });
    }

    res.json({
      success: true,
      formattedText,
      audio: {
        data: audioData.data,
        mimeType: audioData.mimeType || 'audio/wav'
      }
    });

  } catch (error) {
    console.error('Error generating speech:', error);
    res.status(500).json({
      error: 'Failed to generate speech',
      details: error.message
    });
  }
});

// Serve the main page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🎙️  Gemini TTS Emotions app running at http://localhost:${PORT}`);
  if (!process.env.GEMINI_API_KEY) {
    console.log('⚠️  Warning: GEMINI_API_KEY not set. Create a .env file with your API key.');
  }
});
