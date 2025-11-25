# Gemini TTS with Emotions

A web application that uses Google's Gemini 2.5 Pro Preview TTS to generate expressive speech with emotions.

## Features

- **Text Selection with Emotion Popup**: Select any text and choose an emotion from a popup menu
- **Multiple Emotions**: 10 different emotions to choose from (Excited, Sad, Angry, Happy, Fearful, Surprised, Calm, Serious, Whisper, Cheerful)
- **Formatted Text Preview**: See how your text will be sent to the TTS API
- **Audio Playback**: Listen to generated speech directly in the browser
- **History**: Keep track of your generated audio clips

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure API Key**:
   - Copy `.env.example` to `.env`
   - Add your Gemini API key (get one at https://aistudio.google.com/app/apikey)
   ```bash
   cp .env.example .env
   ```

3. **Run the app**:
   ```bash
   npm start
   ```

4. **Open in browser**:
   Navigate to `http://localhost:3000`

## How to Use

1. Type or paste your text in the input area
2. Select any portion of text you want to add emotion to
3. A popup will appear with emotion options - click one to apply
4. The selected text will be formatted as: `(Emotion: "your text")`
5. Click "Generate Speech" to create the audio
6. Listen to the generated speech and view your history

## Example

Input text:
```
Hello, I am your new friend
```

After selecting the text and choosing "Excited":
```
(Excited: "Hello, I am your new friend")
```

## Tech Stack

- **Backend**: Node.js with Express
- **Frontend**: Vanilla HTML/CSS/JavaScript
- **TTS Engine**: Google Gemini 2.5 Pro Preview TTS
