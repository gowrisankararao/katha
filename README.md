# Katha (कथा) · Stories, performed

> One idea in. A performed audio story out. In 11 Indian languages.
Hear a sample story performed by Katha: [docs/sample-story.wav](docs/sample-story.wav)


Katha writes a story from a single idea, then **performs it** with emotion, whispers, laughter and a different voice for every character, using **Sarvam AI**.

Built for the **Sarvam Year-End Hackathon** (Beta Testers track).
## Why Katha matters
Millions of people in India prefer listening to reading, and most apps only read text in one flat voice. Katha performs a story: it gives each character a different voice, adds real emotion, and works in 11 Indian languages. Parents can make bedtime stories, readers can listen to a book page, and creators can publish audio in their own language.

![Katha studio](docs/studio.png)
![A cast of voices](docs/cast.png)
![Narrate in my own voice](docs/myvoice.png)



**Live demo:** see the link in the repository description. **Demo video:** linked in the repository description.

## Who it is for
- **People who prefer listening to reading.** Paste a PDF page or a photo of a book page and Katha performs it (Read More Books).
- **Parents.** Bedtime stories in the child's own language, checked by Sarvam Prism for how suitable they are for children.
- **Creators and teachers** who publish in regional languages and want a story with real characters, not one flat voice.
- **Anyone who wants to hear a story in their own voice** (with consent).

## How to use it (60 seconds)
1. Pick a language and type or speak an idea (or press **Surprise me**).
2. Choose a **story writer**, tick **Cast of voices** if you want characters, and press **Perform story** to write and narrate it. To review it first, choose **Write and edit first** instead.
3. Edit the script. Press **Check story** to see Prism's verdict, or **Translate** to change the language. Use **Document to Story** to upload a PDF or photo.
4. Choose a narrator voice (or record **your own voice**) and use the audio player to perform the script.
5. Save the story in this browser, download the audio, or make a **story card** to share.

The sidebar links take you to each tool; on mobile, open them with the menu button. The workspace defaults to a dark theme, and the top bar changes the story language and theme. Your theme choice is remembered in this browser. **Reset data** removes only saved stories, not the theme, voice, or workspace statistics. The statistics count stories created, distinct languages and voices used, and the duration of completed performances in this browser; activity from before the workspace redesign is not reconstructed.

Open **Katha Bot** for ideas, a quick story, or microphone dictation. Ideas and quick stories use the existing story-writing endpoint. If it cannot return five separate ideas, Katha Bot shows five built-in, English-language suggestions based on your topic. The endpoint requests a story of approximately 130–180 words, so quick stories cannot be guaranteed to last exactly one minute. Dictation uses the current story language.

## Why Katha
Most text-to-speech reads. Stories need to be performed. Katha uses direction tags (`<whisper>`, `<fear>`, `[LAUGH]`) so a story sounds like a person telling it. It is made for bedtime stories, audio for people who prefer listening, and creators who publish in regional languages.

## Sarvam products used
| Product | How Katha uses it |
|---|---|
| **Sarvam's latest TTS model** (beta) | Performs the script with emotion and sound tags, one voice per character |
| **Sarvam LLM** (`sarvam-105b-conversations`) | Writes the story, as prose or as a cast script, and translates it with the tags preserved |
| **Sarvam speech to text** (`saarika`) | Lets you speak your story idea instead of typing |
| **Sarvam Dictate** | Turns your spoken idea into clean text, with fillers removed (plain speech to text is the fallback) |
| **Sarvam Prism** | The **Check story** button asks Prism typed questions about the story: is it fine for children, what is the mood, how intense is it, each with a probability |
| **Sarvam Content Studio** (voice cloning) | **Narrate in my own voice**: record 12 seconds (with a consent tick) and Katha reads the story in your cloned voice |
| **Sarvam Voice Agents** | **Ask the storyteller**: a chat with an agent built on the Sarvam platform, using `sarvam-conv-ai-sdk`. It appears when `SARVAM_APP_ID`, `SARVAM_ORG_ID` and `SARVAM_WORKSPACE_ID` are set |
| **Sarvam Translate** (Mayura) | Translates a script into 11 languages. Only the words are sent, so speaker labels and direction tags stay exactly in place |
| **Sarvam Document AI** | Reads a PDF page or a photo of a book, and Katha turns it into a performed story ("Read more books") |
| **Sarvam Token Factory** | Extra story writers (Gemma 4, GLM 5.3 Flash) you can pick instead of Sarvam 105B |

### Where each product is used in the code
| Product | File and function |
|---|---|
| Sarvam 105B | `core/sarvam.py` `chat`, `make_story`, `document_to_script` |
| Token Factory | `core/sarvam.py` `chat` (models on `/v2`), story writer dropdown |
| Sarvam Prism | `core/sarvam.py` `analyze_story` (Decisions API) |
| Saaras / speech to text | `core/sarvam.py` `transcribe` (fallback) |
| Dictate | `core/sarvam.py` `transcribe` (first choice) |
| Bulbul / latest TTS | `core/sarvam.py` `tts_one` |
| Mayura / Sarvam Translate | `core/sarvam.py` `mayura`, `translate_script` |
| Document AI | `core/sarvam.py` `parse_document` |
| Voice Agents | `core/agent.py` `ask` |
| Content Studio (voice cloning) | `core/sarvam.py` `create_clone`, `clone_tts` |

## Languages
Hindi, English, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Odia.

## Features
- Speak or type an idea, or tap **Surprise me**
- Story as prose, or as a **cast script** where each character gets a different voice
- **Translate** a story into any of the 11 languages, tags kept (Sarvam Translate)
- **Narrate in my own voice** with Sarvam voice cloning (consent required)
- **Check story** with Sarvam Prism: child-safety probability, mood and intensity
- **Narrate a document**: upload a PDF or image, Sarvam Document AI reads it, Katha performs it
- Choose the **story writer**: Sarvam 105B or Token Factory models
- Editable script with one-tap emotion and sound tags
- Live audio visualizer, synced transcript, pause, and **download as .wav**
- **Story library** (saved in your browser) and a shareable **story card** (.png)
- Light and dark themes, mobile friendly, keyboard shortcuts (`Ctrl+Enter`, `Esc`)

## Run it locally
Requires Python 3.10+.

```bash
git clone <this-repo>
cd katha
pip install "sarvamai==<version from your Sarvam beta guide>"
cp .env.example .env      # Windows: copy .env.example .env
# edit .env: add SARVAM_API_KEY and TTS_MODEL
python app.py
```
Open http://localhost:8000

Run the tests: `python -m unittest discover -s tests`
Run the Katha Bot frontend checks (requires Node.js): `node --test tests\test_bot.cjs`

## Host it online (free)
Katha is a plain Python app, so it runs on hosts like Render:
1. Create a **Web Service** from this GitHub repo (runtime: Python).
2. Build command: `pip install "sarvamai==<version from your Sarvam beta guide>"`
3. Start command: `python app.py`
4. Environment variables: `SARVAM_API_KEY`, `TTS_MODEL`, `HOST=0.0.0.0`, `BEHIND_PROXY=1`
5. Optional usage limits to protect your credits: `LIM_STORY` (per visitor per hour), `LIM_TTS`, `DAY_STORY`, `DAY_TTS` (per day, all visitors), `LIM_DOC`, `DAY_DOC` for document reading.
6. Optional Voice Agents chat: add `sarvam-conv-ai-sdk` to the build command and set `SARVAM_APP_ID`, `SARVAM_ORG_ID`, `SARVAM_WORKSPACE_ID` and `SARVAM_AGENT_API_KEY` (the Voice Agents API key).

For local Voice Agents setup, install `sarvam-conv-ai-sdk` and set the same values in `.env`, then restart the server. If the signed-URL request returns 404, check the three IDs against the same agent in Voice Agents **Deploy with code**; if they match, check the SDK endpoint with Sarvam support.

## Project structure
```
app.py             web server and API routes (standard library only)
core/config.py     settings, languages, voice catalogue
core/tags.py       tag cleaning and script splitting (500-character limit, emotion carry-over)
core/sarvam.py     Sarvam chat, Token Factory, Translate, Document AI, text to speech and speech to text
core/limits.py     per-visitor and daily usage limits for public hosting
static/            page, styles (css/) and scripts (js/)
tests/             unit tests
```

## How it works
1. Idea (typed or spoken) becomes a story from Sarvam's LLM, with direction tags.
2. The script is split into sentence-sized parts. The active emotion tag is repeated on each part so the performance does not fade.
3. Parts are voiced three at a time and played in order, so sound starts after the first line.
4. In cast mode, each character label (`Mira:`) is assigned its own voice.

## Responsible use
All voices are **AI-generated**. Katha labels them as such. Your API key stays on your own computer in `.env` and is never committed.

## License
MIT
Updated on Dec 27: more testing and polish.
Added Voice Agents chat, polished the studio, and tested all 11 languages.
## Changelog
- Dec 27: Added Voice Agents chat and improved the README.
- Dec 28: Made an explainer video of the full workflow and polished the demo.
- Dec 28: Tested every feature again and improved the documentation.

- Dec 29: Final polish and testing before submission.